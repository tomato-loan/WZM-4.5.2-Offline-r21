  function gameStarted() {
    if (state.gameStartedAt) return true;
    if (Process.findModuleByName("libgame.so") === null) return false;
    state.gameStartedAt = Date.now();
    log("game started " + Math.round((state.gameStartedAt - state.bootStartedAt) / 1e3) + " s after script load");
    return true;
  }
  // Which base APK we run in: the r20 test build ships its own launcher, r20 release and r21 use the 7723 base
  function detectShell() {
    if (state.shell) return state.shell;
    let shell = "7723";
    try {
      frida_java_bridge_default.use("com.wzm.boot.Config");
      shell = "launcher";
    } catch (_) {
    }
    state.shell = shell;
    log("shell " + shell);
    if (shell === "7723") logPackLayout();
    return shell;
  }
  // Log the data folder layout to see whether an imported data pack is picked up
  function logPackLayout() {
    try {
      const F = frida_java_bridge_default.use("java.io.File");
      const list = (path, depth) => {
        const dir = F.$new(path);
        const kids = dir.listFiles();
        if (kids === null) return [path + " (none)"];
        const out = [];
        for (let i = 0; i < kids.length && out.length < 40; i++) {
          const k = kids[i];
          const name = String(k.getName());
          if (k.isDirectory()) {
            const n = k.listFiles();
            out.push("  ".repeat(depth) + name + "/ " + (n === null ? 0 : n.length));
            if (depth < 1 && name !== "zone") out.push(...list(String(k.getPath()), depth + 1));
          } else out.push("  ".repeat(depth) + name + " " + k.length());
        }
        return out;
      };
      log("pack layout:\n" + list("/storage/emulated/0/Android/data/" + PKG, 0).join("\n"));
      log("prefs: " + list("/data/user/0/" + PKG + "/shared_prefs", 0).join(" | "));
    } catch (e) {
      log("pack layout: " + e);
    }
  }
  function bootstrapJava() {
    if (!frida_java_bridge_default.available || state.javaRegistering || state.disposing || state.lifecycle !== null) return;
    state.javaRegistering = true;
    frida_java_bridge_default.perform(() => {
      try {
        const app = frida_java_bridge_default.use("android.app.ActivityThread").currentApplication();
        if (app === null) return;
        registerUiClasses();
        state.app = frida_java_bridge_default.retain(app);
        const lifecycle = state.uiClasses.lifecycle.$new();
        app.registerActivityLifecycleCallbacks(lifecycle);
        state.lifecycle = frida_java_bridge_default.retain(lifecycle);
        log("activity lifecycle hook registered");
        detectShell();
        findExistingActivity();
        padInput.start();
        crashGuard.armJava();
        checkLastExit();
        setTimeout(() => checkHotUpdate(false), 15e3);
        setTimeout(fetchTexts, 2e4);
        setTimeout(fetchIcon, 22e3);
        // Catch a publish made while the game is running: look again whenever the lobby is up.
        setInterval(() => {
          if (session.phase === "MENU") maybeCheckHot("lobby");
        }, 3e4);
        // In the lobby 15 s with no floating ball: send the log.
        setInterval(() => {
          if (session.phase === "MENU" && state.ball === null) {
            if (!state.noBallSince) state.noBallSince = Date.now();
            else if (Date.now() - state.noBallSince >= 15e3) reportNoUi("lobby");
          } else state.noBallSince = 0;
        }, 5e3);
      } catch (e) {
        log("java init: " + e);
      } finally {
        state.javaRegistering = false;
      }
    });
  }
  function onReadinessChanged() {
    onUi(() => {
      if (state.disposing) return;
      if (!uiAllowed()) {
        if (state.ball !== null) state.ball.setVisibility(frida_java_bridge_default.use("android.view.View").GONE.value);
        setPanelVisible(false);
      } else if (state.ball !== null) {
        state.ball.setVisibility(frida_java_bridge_default.use("android.view.View").VISIBLE.value);
      } else if (state.pendingActivity !== null) {
        const a = state.pendingActivity;
        state.pendingActivity = null;
        showForActivity(a);
      } else findExistingActivity();
    });
  }
  function createLocalNativeRuntime() {
    return {
      now() {
        return Date.now();
      },
      arch() {
        return Process.arch;
      },
      findModule(name) {
        return Process.findModuleByName(name);
      },
      range(address) {
        return Process.findRangeByAddress(address);
      },
      hexBytes(address, n) {
        const bytes = new Uint8Array(address.readByteArray(n));
        let hex = "";
        for (const b of bytes) hex += b.toString(16).padStart(2, "0");
        return hex;
      },
      readPointer(address) {
        return address.readPointer();
      },
      writePointer(address, value) {
        address.writePointer(value);
      },
      nullPointer() {
        return ptr(0);
      },
      readUtf8: readBoundedUtf8,
      createBindings({ load, pcall, toString: toString2, source, menuProbeSource, menuRecoveryProbeSource }) {
        return {
          load: new NativeFunction(load, "int", ["pointer", "pointer", "size_t", "pointer", "pointer"]),
          pcall: new NativeFunction(pcall, "int", ["pointer", "int", "int", "int"]),
          toString: new NativeFunction(toString2, "pointer", ["pointer", "int", "pointer"]),
          fenceBuffer: Memory.allocUtf8String(source),
          menuProbeBuffer: menuProbeSource ? Memory.allocUtf8String(menuProbeSource) : null,
          menuProbeByteLength: menuProbeSource ? menuProbeSource.length : 0,
          menuRecoveryProbeBuffer: menuRecoveryProbeSource ? Memory.allocUtf8String(menuRecoveryProbeSource) : null,
          menuRecoveryProbeByteLength: menuRecoveryProbeSource ? menuRecoveryProbeSource.length : 0,
          chunkName: Memory.allocUtf8String("=wzm_standalone_fence")
        };
      },
      attach(address, callback) {
        return attachAnywhere(address, { onEnter: callback });
      }
    };
  }
  var STALL_MS = 35e3;
  var hookInstalledAt = 0;
  var stallStage = "";
  var storageChecked = false;
  function freeStorageGB() {
    const buf = Memory.alloc(128);
    const fn = new NativeFunction(Module.getGlobalExportByName("statvfs"), "int", ["pointer", "pointer"]);
    if (fn(Memory.allocUtf8String("/storage/emulated/0"), buf) !== 0) return -1;
    return buf.readU64().toNumber() * buf.add(32).readU64().toNumber() / 1073741824;
  }
  // Dump where each game thread sits when boot stalls
  var stuckDumps = 0;
  function dumpStuckThreads(why) {
    if (stuckDumps >= (TEST ? 8 : 2)) return;
    stuckDumps++;
    try {
      const g = Process.findModuleByName("libgame.so");
      const lo = g ? g.base : null, hi = g ? g.base.add(g.size) : null;
      const at = (p) => {
        try {
          if (lo && p.compare(lo) >= 0 && p.compare(hi) < 0) return "g+" + p.sub(lo).toString(16);
          const m = Process.findModuleByAddress(p);
          return m ? m.name.replace(/\.so$/, "") + "+" + p.sub(m.base).toString(16) : p.toString();
        } catch (_) {
          return "?";
        }
      };
      const lines = [];
      for (const t of Process.enumerateThreads()) {
        let bt = [];
        try {
          bt = Thread.backtrace(t.context, Backtracer.FUZZY).slice(0, 16);
        } catch (_) {
        }
        const pc = at(t.context.pc), fr = bt.map(at);
        const key = t.id === Process.id || /WZM_Main|Present|RenderThread/.test(t.name || "");
        if (!key && !(pc + fr.join(" ")).includes("g+")) continue;
        if (t.id === Process.id) t.name = "main";
        lines.push((t.name || t.id) + " " + t.state + " pc " + pc + " | " + fr.join(" "));
        if (lines.length >= 40) break;
      }
      log("stuck threads (" + why + ", " + lines.length + "):\n" + lines.join("\n"));
    } catch (e) {
      log("stuck threads: " + e);
    }
  }
  function stallWatchdog() {
    if (state.everReady) {
      if (state.stallCountCleared !== true) {
        state.stallCountCleared = true;
        storage.write("wzm_stall_count", "0");
      }
      return;
    }
    const st = state.bootStage;
    // Unpacking or still on the launcher: check free space once, no upload, no restart
    if (st === "WAIT_LIBGAME") {
      state.unpackSeenAt = Date.now();
      if (!storageChecked && state.bootStartedAt && Date.now() - state.bootStartedAt > 6e4 && storage.read("wzm_launcher_ui") !== "1") {
        storageChecked = true;
        try {
          const gb = freeStorageGB();
          log("unpacking, free storage " + gb.toFixed(1) + " GB");
          if (gb >= 0 && gb < 4) bootToast(trf("Only {1} GB of storage left. Unpacking the data pack will fail. Free up 15 GB or more, then open the game again.", gb.toFixed(1)));
        } catch (e) {
          log("storage check: " + e);
        }
      }
      return;
    }
    // Restart the timer once we move from waiting for the engine to hooking
    if (st !== stallStage) {
      if (stallStage === "WAIT_ENGINE" && hookInstalledAt > 0) hookInstalledAt = 0;
      stallStage = st || "";
    }
    // Any boot that is not ready after 75 s sends its log once, whatever the stage, so a
    // launch stuck on the game's own "Connecting to Services" screen still reports.
    if (!state.earlyStallSent && state.bootStartedAt && Date.now() - Math.max(state.bootStartedAt, state.unpackSeenAt || 0) > 75e3) {
      state.earlyStallSent = true;
      log("boot not ready after 75 s at " + (st || "none"));
      if (st === "WAIT_LUI_FRAME") dumpStuckThreads("75 s");
      try {
        uploadLogs("boot_stall", String(st || "none"), true, true);
      } catch (e) {
        log("stall upload: " + e);
      }
    }
    if (!st || st === "WAIT_15S" || st === "WAIT_LIBGAME" || st === "NATIVE_UNSUPPORTED") return;
    if (st === "WAIT_ENGINE" && Date.now() - Math.max(state.bootStartedAt, state.unpackSeenAt || 0) < 12e4) return;
    if (hookInstalledAt === 0) hookInstalledAt = Date.now();
    // First run builds caches: wait 180 s; a launch after a crash waits 90 s
    const firstRun = !!state.unpackSeenAt || storage.read("wzm_menu_ok") !== "1";
    if (firstRun && !state.firstRunToast) {
      state.firstRunToast = true;
      log("boot: first run, wait up to 180 s");
      bootToast(tr("First launch is loading, this can take 1 to 3 minutes. Please do not exit."));
    }
    let limit = st === "WAIT_LUI_FRAME" ? STALL_MS + (state.engineLate ? 2e4 : 0) : 6e4;
    // First run while unpacking waits 180 s, otherwise reopen after 90 s
    if (firstRun) limit = state.unpackSeenAt ? 18e4 : 9e4;
    else if (state.prevAbnormal) limit = Math.max(limit, 9e4);
    if (hookInstalledAt < 0 || Date.now() - hookInstalledAt < limit) return;
    hookInstalledAt = -1;
    dumpStuckThreads("stall " + st);
    const n = parseInt(storage.read("wzm_stall_count") || "0", 10) || 0;
    // Reopen at most once, first run included (assets are ready on the second launch)
    if (n >= 1) {
      log("boot stall at " + st + ": giving up after " + n + " automatic restarts" + (firstRun ? " (first run)" : ""));
      storage.write("wzm_stall_count", "0");
      if (BOOT_INFO.from === "hot") storage.write(HOT_NAME + "/boots", "0");
      bootToast(tr("Startup got stuck. Close the game fully, wait 10 seconds, then open it again."));
      return;
    }
    storage.write("wzm_stall_count", String(n + 1));
    // The game stuck before the menu: that is not the hot script's fault, so it does not
    // count toward rolling the script back.
    if (BOOT_INFO.from === "hot") storage.write(HOT_NAME + "/boots", "0");
    log("boot stall at " + st + " (" + Math.round(limit / 1e3) + " s): automatic restart " + (n + 1));
    bootToast(trf("Startup got stuck, restarting (attempt {1})", n + 1));
    if (n < 3) {
      try {
        uploadLogs("boot_stall", st, true, true);
      } catch (_) {
      }
      setTimeout(relaunchGame, 4e3);
    } else relaunchGame();
  }
  function beginNativeBoot() {
    if (state.nativeSupervisor !== null) return;
    try {
      state.nativeSupervisor = createNativeBootSupervisor({
        runtime: createLocalNativeRuntime(),
        fenceSource: FENCE_LUA_SOURCE,
        fenceByteLength: FENCE_SOURCE_BYTE_LENGTH,
        startMs: state.bootStartedAt,
        minDelayMs: MIN_NATIVE_DELAY_MS,
        // Wait until the game itself is past its startup (no official-service lookups for
        // 8 s and libgame loaded for 20 s) before hooking the menu, at most 60 s extra.
        canInstall() {
          const now = Date.now();
          if (!state.engineSeenAt) {
            if (Process.findModuleByName("libgame.so") === null) return true;
            state.engineSeenAt = now;
            state.engineLate = state.lastDeadDnsAt > 0;
          }
          if (state.waitEngineSince === undefined) state.waitEngineSince = now;
          if (now - state.waitEngineSince > 6e4) return true;
          if (state.lastDeadDnsAt && now - state.lastDeadDnsAt < 8e3) return false;
          return !state.engineLate || now - state.engineSeenAt >= 2e4;
        },
        fingerprint: GAME_FINGERPRINT,
        menuProbeSource: MAINMENU_PROBE,
        menuRecoveryProbeSource: MAINMENU_RECOVERY_PROBE,
        // Once the offline session owns the menu (like the Mac watch.py detaching
        // after boot), the boot fence stops re-running; the keeper takes over.
        isNativeMatchPending() {
          return session.phase !== "IDLE";
        },
        isNativeMatchObserved() {
          return false;
        },
        notifyMatchUiContinuity(visible) {
          state.menuContinuity = visible;
          onReadinessChanged();
        },
        onVerifiedLuiFrame() {
        },
        onLuiReset() {
        },
        notifyStage(stage) {
          state.bootStage = stage;
        },
        notifyReady(ready) {
          state.nativeReady = ready;
          if (ready && !state.everReady) {
            state.everReady = true;
            cdniAfterMenu();
            // Remember the first successful menu so later launches count as normal
            if (storage.read("wzm_menu_ok") !== "1") storage.write("wzm_menu_ok", "1");
            setTimeout(() => {
              armCrashWitness();
              armGearSlotGuard();
              armErrorMute();
              armStaleSceneGuard();
              markHealthy();
              try {
                installFrameCounters();
                crashGuard.armNative();
              } catch (e) {
                log("fx start: " + e);
              }
              probeHookSites();
              try {
                installModeGuard();
              } catch (e) {
                log("mode guard: " + e);
              }
              try {
                gfxLive.start(effectiveGfx(null));
              } catch (e) {
                log("gfx start: " + e);
              }
              session.prepareMenu({ classIndex: state.classIndex, map: MAPS[state.mapIndex].native, gfx: { ...state.gfx } });
            }, 2e3);
          }
          onReadinessChanged();
        },
        log: (m) => log("[boot] " + m)
      });
      state.nativeBootTimer = setInterval(() => {
        if (state.disposing || state.nativeSupervisor === null) return;
        try {
          state.nativeSupervisor.tick();
        } catch (e) {
          log("boot tick: " + e);
        }
        stallWatchdog();
      }, 1e3);
      log("native boot supervisor staged");
    } catch (e) {
      state.bootStage = "NATIVE_UNSUPPORTED";
      log("native supervisor unavailable: " + e);
    }
  }
  // Official hosts: logged during boot, only cdni can be looped back
  var CDNI_HOST = /(^|\.)cdni\.callofduty\.com/i;
  var DEAD_HOSTS = /demonware\.net|callofduty\.com|activision\.com|cod\.qq\.com|codefusion|atvi/i;
  var BOOT_DONE_STAGES = { MAINMENU_FENCE_READY: 1, LUI_ACTIVE_OUTSIDE_MAINMENU: 1, IN_MATCH_NATIVE_LUI_FRAME: 1, FENCE_LUA_EXECUTED: 1 };
  function installBootDnsGuard() {
    try {
      const gai = Module.findGlobalExportByName("getaddrinfo");
      if (gai === null) {
        log("boot dns: getaddrinfo not found");
        return;
      }
      let n = 0, blocked = 0, cdniHits = 0;
      Interceptor.attach(gai, {
        onEnter(a) {
          this.host = "";
          try {
            this.host = a[0].isNull() ? "" : (a[0].readCString(96) || "").replace(/[^\x21-\x7e].*$/, "");
          } catch (_) {
          }
          this.t = Date.now();
          this.block = false; // official hosts are logged, not blocked
          this.cdni = false; // cdni loopback caused more black screens, log only
          if (this.cdni) {
            let v6 = false;
            try {
              v6 = !a[2].isNull() && a[2].add(4).readS32() === 10;
            } catch (_) {
            }
            this.keep = Memory.allocUtf8String(v6 ? "::1" : "127.0.0.1");
            a[0] = this.keep;
            if (++cdniHits <= 12) log("boot dns: cdni " + this.host + " -> " + (v6 ? "::1" : "127.0.0.1"));
          }
          if (this.block) {
            this.keep = Memory.allocUtf8String("invalid.");
            a[0] = this.keep;
          }
        },
        onLeave(r) {
          if (this.block) {
            r.replace(ptr(8));
            blocked++;
            state.lastDeadDnsAt = Date.now();
            if (blocked <= 12) log("boot dns: failed fast " + this.host);
            return;
          }
          if (state.everReady) return;
          n++;
          if (n <= 80) log("boot dns: " + this.host + (this.cdni ? " (loopback)" : "") + " " + (Date.now() - this.t) + " ms rc " + r.toInt32());
        }
      });
      log("boot dns observe only (" + BUILD + ")");
    } catch (e) {
      log("boot dns guard: " + e);
    }
  }
  // An interrupted content index swap leaves a .tmp that stalls every later boot.
  // If the main file exists and there is no .bak, move the .tmp to files/wzm_bak/.
  var EXT_FILES = "/storage/emulated/0/Android/data/" + PKG + "/files";
  var CDNI_LEFTOVERS = ["cdni.ipid", "307159b538a300e6dhf24aa86d390d8gf1d81075"];
  function libc(name, ret, args) {
    const p = Module.findGlobalExportByName(name);
    return p === null ? null : new NativeFunction(p, ret, args);
  }
  function cleanCdniLeftovers() {
    try {
      const access = libc("access", "int", ["pointer", "int"]);
      const rename = libc("rename", "int", ["pointer", "pointer"]);
      const mkdir = libc("mkdir", "int", ["pointer", "int"]);
      if (!access || !rename || !mkdir) return;
      const has = (p) => access(Memory.allocUtf8String(p), 0) === 0;
      let moved = 0;
      for (const base of CDNI_LEFTOVERS) {
        const main = EXT_FILES + "/" + base, tmp = main + ".tmp";
        if (!has(tmp)) continue;
        if (!has(main) || has(main + ".bak")) {
          log("cdni leftover " + base + ".tmp kept (main " + has(main) + ", bak " + has(main + ".bak") + ")");
          continue;
        }
        mkdir(Memory.allocUtf8String(EXT_FILES + "/wzm_bak"), 448);
        const rc = rename(Memory.allocUtf8String(tmp), Memory.allocUtf8String(EXT_FILES + "/wzm_bak/" + base + ".tmp." + Date.now()));
        log("cdni leftover " + base + ".tmp moved rc " + rc);
        if (rc === 0) moved++;
      }
      if (moved > 0) storage.write("wzm_cdni_fix", String(Date.now()));
    } catch (e) {
      log("cdni leftover: " + e);
    }
  }
  // Trace reads and writes of these files during boot
  function watchCdniFiles() {
    try {
      let n = 0;
      const want = (p) => p.indexOf("/files/cdni") >= 0 || p.indexOf("/files/307159") >= 0;
      const hook = (name, pathArg, extra) => {
        const f = Module.findGlobalExportByName(name);
        if (f === null) return;
        cdniHooks.push(Interceptor.attach(f, {
          onEnter(a) {
            if (state.everReady || n >= 60) return;
            let p = "";
            try {
              p = a[pathArg].readCString(200) || "";
            } catch (_) {
              return;
            }
            if (!want(p)) return;
            n++;
            log("cdni io " + name + " " + p.slice(p.lastIndexOf("/") + 1) + (extra ? " " + extra(a) : "") + " stage " + state.bootStage);
          }
        }));
      };
      setTimeout(unwatchCdniFiles, 18e4);
      hook("openat", 1, (a) => "flags 0x" + a[2].toInt32().toString(16));
      hook("rename", 0, (a) => {
        try {
          const t = a[1].readCString(200) || "";
          return "-> " + t.slice(t.lastIndexOf("/") + 1);
        } catch (_) {
          return "";
        }
      });
      hook("unlink", 0, null);
    } catch (e) {
      log("cdni watch: " + e);
    }
  }
  var cdniHooks = [];
  function unwatchCdniFiles() {
    for (const h of cdniHooks.splice(0)) {
      try {
        h.detach();
      } catch (_) {
      }
    }
  }
  function cdniAfterMenu() {
    unwatchCdniFiles();
    try {
      const at = storage.read("wzm_cdni_fix");
      if (!at) return;
      log("cdni fix: menu reached " + Math.round((Date.now() - Number(at)) / 1e3) + " s after cleanup");
      removeFile(FILES_DIR + "/wzm_cdni_fix");
    } catch (_) {
    }
  }
  // Test build: sample the main thread every 10 s without hooks, upload a boot log at 100 s
  var testProbeOn = false;
  function testProbe() {
    if (testProbeOn) return;
    testProbeOn = true;
    const t0 = Date.now();
    let last = "";
    const iv = setInterval(() => {
      const sec = Math.round((Date.now() - t0) / 1e3);
      try {
        for (const t of Process.enumerateThreads()) {
          if (t.name !== "WZM_Main") continue;
          const g = Process.findModuleByName("libgame.so");
          const fr = Thread.backtrace(t.context, Backtracer.FUZZY).slice(0, 6).map((p) => {
            if (g && p.compare(g.base) >= 0 && p.compare(g.base.add(g.size)) < 0) return "g+" + p.sub(g.base).toString(16);
            const m = Process.findModuleByAddress(p);
            return m ? m.name.replace(/\.so$/, "") + "+" + p.sub(m.base).toString(16) : "?";
          }).join(" ");
          if (fr !== last) log("test probe " + sec + " s, main loop: " + fr);
          last = fr;
        }
      } catch (e) {
        log("test probe: " + e);
      }
      if (sec >= (state.testDelay === 1 ? 120 : 100)) {
        clearInterval(iv);
        log("test probe done: boot " + state.bootStage + ", ready " + !!state.everReady + ", delay " + state.testDelay);
        dumpStuckThreads("test " + sec + " s");
        try {
          uploadLogs(state.everReady ? "test_ok" : "test_stuck", "delay " + state.testDelay, !state.everReady, true);
        } catch (e) {
          log("test upload: " + e);
        }
      }
    }, 1e4);
  }
  rpc.exports = {
    init(stage) {
      if (TEST) testProbe();
      if (TEST && state.testDelay === 1 && !state.testDelayDone) {
        // Test switch: no hooks for 90 s, only read thread state
        log("test: startup hooks delayed 90 s");
        setTimeout(() => {
          state.testDelayDone = true;
          log("test: delay over, installing hooks");
          rpc.exports.init(stage);
        }, 9e4);
        return;
      }
      state.bootStartedAt = Date.now();
      log("gadget init stage=" + stage);
      // Before the menu only the first-frame hook is installed, no file or DNS hooks
      log("boot: no io/dns hooks before menu (2516)");
      beginNativeBoot();
      state.bootTimer = setInterval(() => {
        if (Date.now() - state.bootStartedAt < UI_AFTER_MS) return;
        // Game not up yet (unpacking or launcher), leave Java alone
        if (!gameStarted()) return;
        if (state.lifecycle === null && Date.now() - state.lastBootstrapAttemptAt >= 5e3) {
          state.lastBootstrapAttemptAt = Date.now();
          bootstrapJava();
        }
        if (state.lifecycle !== null) {
          clearInterval(state.bootTimer);
          state.bootTimer = null;
        }
      }, 500);
    },
    dispose() {
      state.disposing = true;
      if (state.bootTimer !== null) clearInterval(state.bootTimer);
      if (state.nativeBootTimer !== null) clearInterval(state.nativeBootTimer);
      if (state.nativeSupervisor !== null) state.nativeSupervisor.dispose();
    }
  };
})();

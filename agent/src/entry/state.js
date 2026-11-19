  var prefs = (() => {
    try {
      return JSON.parse(storage.read("wzm_prefs.json") || "{}");
    } catch (_) {
      return {};
    }
  })();

  var state = {
    bootStartedAt: 0,
    bootTimer: null,
    nativeBootTimer: null,
    nativeSupervisor: null,
    bootStage: "WAIT_15S",
    nativeReady: false,
    everReady: false,
    menuContinuity: false,
    lifecycle: null,
    app: null,
    uiClasses: null,
    uiClassReady: false,
    javaRegistering: false,
    lastBootstrapAttemptAt: 0,
    pendingActivity: null,
    activity: null,
    panel: null,
    ball: null,
    ui: {},
    drag: null,
    ballDrag: null,
    mapIndex: clampIndex(prefs.mapIndex, MAPS.length, 0),
    modeIndex: clampIndex(prefs.modeIndex, MODES.length, 0),
    difficultyIndex: clampIndex(prefs.difficultyIndex, DIFFICULTIES.length, 3),
    enemies: clampInt(prefs.enemies, 0, 6, 5),
    classIndex: clampInt(prefs.classIndex, 0, 4, 0),
    friends: clampInt(prefs.friends, 0, 6, 0),
    thirdPerson: prefs.thirdPerson === true,
    lang: prefs.lang === "en" ? "en" : "zh",
    fpsOverlay: prefs.fpsOverlay === true,
    highRefresh: prefs.highRefresh === true,
    ballMode: clampInt(prefs.ballMode, 0, 2, 0),
    ballAlpha: clampInt(prefs.ballAlpha, 2, 10, 9),
    testDelay: clampInt(prefs.testDelay, 0, 1, 0),
    padMode: clampInt(prefs.padMode, 0, 1, 0),
    autoRejoin: false,
    randomLoadout: prefs.randomLoadout === true,
    fpsView: null,
    lastReq: null,
    wasInMatch: false,
    gfx: sanitizeGfx(prefs.gfx),
    tab: "match",
    subTab: "display",
    selMatch: null,
    selGfx: null,
    lastMap: null,
    statusText: "Waiting for the main menu\u2026",
    disposing: false
  };
  function clampIndex(v, n, d) {
    return Number.isInteger(v) && v >= 0 && v < n ? v : d;
  }
  function clampInt(v, lo, hi, d) {
    return Number.isInteger(v) && v >= lo && v <= hi ? v : d;
  }
  function readTail(path, maxBytes) {
    try {
      const t = File.readAllText(path);
      return t.length > maxBytes ? "\u2026(earlier lines cut)\u2026\n" + t.slice(t.length - maxBytes) : t;
    } catch (e) {
      return "(could not read " + path + ": " + e + ")";
    }
  }
  function exportLogs() {
    if (!frida_java_bridge_default.available) {
      setStatus("Export failed: Java not ready");
      return;
    }
    frida_java_bridge_default.perform(() => {
      try {
        const Build = frida_java_bridge_default.use("android.os.Build");
        const VERSION_ = frida_java_bridge_default.use("android.os.Build$VERSION");
        const model = String(Build.MANUFACTURER.value) + " " + String(Build.MODEL.value);
        const stamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-").slice(0, 19);
        const name = "WZM_logs_" + String(Build.MODEL.value).replace(/[^A-Za-z0-9]+/g, "_") + "_" + stamp + ".txt";
        let logcat = "";
        try {
          const Runtime2 = frida_java_bridge_default.use("java.lang.Runtime");
          const String_ = frida_java_bridge_default.use("java.lang.String");
          const cmd = frida_java_bridge_default.array("java.lang.String", ["logcat", "-d", "-v", "time", "-t", "12000", "--pid", String(Process.id)]);
          const proc = Runtime2.getRuntime().exec(cmd);
          const reader = frida_java_bridge_default.use("java.io.BufferedReader").$new(frida_java_bridge_default.use("java.io.InputStreamReader").$new(proc.getInputStream()));
          const sb = frida_java_bridge_default.use("java.lang.StringBuilder").$new();
          let line, n = 0;
          const NOISE = /VideoCapabilities|AudioCapabilities|cr_VAUtil|AdrenoVK|qdgralloc|BufferQueue|BLASTBuffer|ANDR-VIVO-PERF|VSPA|HWUI|I\/Surface|LayerState|ImeTracker|getRealid|AudioStreamBuilder|AudioTrack|ViewRootImpl|InsetsController|Choreographer|VRI\[/;
          while ((line = reader.readLine()) !== null && n < 12e3) {
            if (NOISE.test(String(line))) continue;
            sb.append(line);
            sb.append(String_.$new("\n"));
            n++;
          }
          reader.close();
          logcat = String(sb.toString());
        } catch (e) {
          logcat = "(logcat unavailable: " + e + ")";
        }
        let snap = {};
        try {
          snap = session.snapshot();
        } catch (_) {
        }
        const header = [
          "WZM offline log export",
          "agent " + VERSION + ", pid " + Process.id + ", " + (/* @__PURE__ */ new Date()).toISOString(),
          "device " + model + " (" + String(Build.DEVICE.value) + "), Android " + String(VERSION_.RELEASE.value) + " (API " + VERSION_.SDK_INT.value + "), ABI " + String(Build.SUPPORTED_ABIS.value[0]),
          "boot stage " + state.bootStage + ", session phase " + session.phase + ", graphics " + (gfxLive.started ? gfxLive.status() : "not started"),
          "session " + JSON.stringify(snap).slice(0, 600),
          "prefs " + JSON.stringify({
            mapIndex: state.mapIndex,
            modeIndex: state.modeIndex,
            enemies: state.enemies,
            friends: state.friends,
            classIndex: state.classIndex,
            gfx: state.gfx
          })
        ].join("\n");
        const lc = logcat.length > 4e4 ? logcat.slice(logcat.length - 4e4) : logcat;
        const body = header + "\n\n===== game process logcat (filtered) =====\n" + lc + "\n\n===== agent log (files/wzm_offline.log) =====\n" + readTail(FILES_DIR + "/wzm_offline.log", 6e5) + "\n";
        const LIMIT = 15e4;
        const text2 = body.length > LIMIT ? header + "\n\n\u2026(older lines cut)\u2026\n" + body.slice(body.length - (LIMIT - header.length - 40)) : body;
        const app = frida_java_bridge_default.use("android.app.ActivityThread").currentApplication();
        log("logs ready to share (" + text2.length + " chars)");
        let savedTo = "";
        try {
          const CV = frida_java_bridge_default.use("android.content.ContentValues").$new();
          const put = CV.put.overload("java.lang.String", "java.lang.String");
          put.call(CV, "_display_name", name);
          put.call(CV, "mime_type", "text/plain");
          put.call(CV, "relative_path", "Download/");
          const resolver = app.getContentResolver();
          const uri = resolver.insert(frida_java_bridge_default.use("android.provider.MediaStore$Downloads").EXTERNAL_CONTENT_URI.value, CV);
          if (uri === null) throw new Error("MediaStore insert returned null");
          const os = resolver.openOutputStream(uri);
          os.write(frida_java_bridge_default.use("java.lang.String").$new(text2).getBytes("UTF-8"));
          os.flush();
          os.close();
          savedTo = "Download/" + name;
          log("logs saved to " + savedTo);
        } catch (e) {
          log("save to Download failed: " + e);
          try {
            const dir = app.getExternalFilesDir(null);
            const f = frida_java_bridge_default.use("java.io.File").$new(dir, name);
            const fos = frida_java_bridge_default.use("java.io.FileOutputStream").$new(f);
            const raw = frida_java_bridge_default.use("java.lang.String").$new(text2).getBytes("UTF-8");
            fos.write(raw, 0, raw.length);
            fos.close();
            savedTo = String(f.getAbsolutePath());
          } catch (e2) {
            log("save fallback failed: " + e2);
          }
        }
        frida_java_bridge_default.scheduleOnMainThread(() => {
          try {
            const Intent = frida_java_bridge_default.use("android.content.Intent");
            const send = Intent.$new("android.intent.action.SEND");
            send.setType("text/plain");
            send.putExtra.overload("java.lang.String", "java.lang.String").call(send, "android.intent.extra.SUBJECT", jstr(name));
            send.putExtra.overload("java.lang.String", "java.lang.String").call(send, "android.intent.extra.TEXT", jstr(text2));
            const chooser = Intent.createChooser(send, jstr("Send WZM logs"));
            const ctx = state.activity !== null ? state.activity : app;
            if (state.activity === null) chooser.addFlags(268435456);
            ctx.startActivity(chooser);
            setStatus(savedTo ? "Logs saved to " + savedTo : "Logs ready: pick an app to send them (WhatsApp, Telegram, email\u2026).");
          } catch (e) {
            log("share sheet: " + e);
            setStatus("Share failed: " + String(e).slice(0, 120));
          }
        });
      } catch (e) {
        log("export failed: " + e);
        setStatus("Export failed: " + String(e).slice(0, 120));
      }
    });
  }
  function savePrefs() {
    try {
      savePrefsRaw();
    } catch (e) {
      log("savePrefs: " + e);
    }
  }
  function savePrefsRaw() {
    storage.write("wzm_prefs.json", JSON.stringify({
      mapIndex: state.mapIndex,
      modeIndex: state.modeIndex,
      difficultyIndex: state.difficultyIndex,
      classIndex: state.classIndex,
      enemies: state.enemies,
      friends: state.friends,
      thirdPerson: state.thirdPerson,
      lang: state.lang,
      fpsOverlay: state.fpsOverlay,
      highRefresh: state.highRefresh,
      ballMode: state.ballMode,
      ballAlpha: state.ballAlpha,
      testDelay: state.testDelay,
      padMode: state.padMode,
      autoRejoin: state.autoRejoin,
      randomLoadout: state.randomLoadout,
      gfx: state.gfx
    }, (k, v) => typeof v === "bigint" ? Number(v) : v));
  }
  function logNearGaps() {
    const N = (p) => Number(p.toString());
    const m = Process.getModuleByName("libgame.so");
    const lo = N(m.base), hi = lo + m.size;
    const rs = Process.enumerateRanges("---").map((r) => ({
      a: N(r.base),
      b: N(r.base) + r.size,
      prot: r.protection,
      file: r.file ? r.file.path.split("/").pop() : ""
    })).sort((x, y) => x.a - y.a);
    const MB = 1024 * 1024, gaps = [];
    for (let i = 1; i < rs.length; i++) if (rs[i].a > rs[i - 1].b) gaps.push({ a: rs[i - 1].b, b: rs[i].a });
    const dist = (g) => g.b <= lo ? lo - g.b : g.a >= hi ? g.a - hi : 0;
    const near = gaps.filter((g) => dist(g) < 512 * MB);
    log("near gaps (libgame 0x" + lo.toString(16) + " " + (m.size / MB).toFixed(0) + "MB): " + near.map((g) => (g.b <= lo ? "below " : "above ") + (dist(g) / MB).toFixed(1) + "MB size " + ((g.b - g.a) / MB).toFixed(2) + "MB").join("; "));
    const around = rs.filter((r) => r.b <= lo && lo - r.b < 160 * MB || r.a >= hi && r.a - hi < 160 * MB);
    log("maps near libgame: " + around.map((r) => (r.a < lo ? "-" + ((lo - r.a) / MB).toFixed(1) : "+" + ((r.a - hi) / MB).toFixed(1)) + "MB " + ((r.b - r.a) / MB).toFixed(2) + "MB " + r.prot + " " + r.file).join(" | ").slice(0, 2500));
  }
  // Keep the menu in MP mode (11); switching from WZ mode (10) would trigger an online reload
  function installModeGuard() {
    const base = Process.getModuleByName("libgame.so").base;
    const cur = base.add(0xc115ea8), pend = base.add(0xc115eb0);
    const table = () => base.add(0x54d9b30).readPointer();
    const hashOf = (i) => table().add(i * 424).readU64().and(uint64("0x7fffffffffffffff"));
    const force = (why) => {
      cur.writeU8(11);
      pend.writeU8(11);
      log("mode guard: menu set to multiplayer (" + why + ")");
    };
    const menuIdle = () => !session.matchActive && session.phase !== "RETURNING";
    Interceptor.attach(base.add(0x3ab285c), { onEnter(a) {
      try {
        if (!menuIdle()) return;
        const c = cur.readU8();
        const req = uint64(a[0].toString()).and(uint64("0x7fffffffffffffff"));
        if (c === 10 && req.equals(hashOf(11))) {
          a[0] = ptr(hashOf(10).toString());
          force("gear up tab");
        }
      } catch (e) {
        log("mode guard hook: " + e);
      }
    } });
    log("mode guard on, menu mode " + cur.readU8());
    // Open Gear Up on Multiplayer, which is what matches use. Same write the tab guard
    // makes, done up front so the page does not start on Battle Royale.
    try {
      if (menuIdle() && cur.readU8() === 10) force("menu ready");
    } catch (e) {
      log("mode guard start: " + e);
    }
  }
  function probeHookSites() {
    const base = Process.getModuleByName("libgame.so").base;
    const bad = [], relayed = [];
    for (const off of PROBE_SITES) {
      const site = base.add(off);
      try {
        if (false) {
          if (relayPossible(site)) relayed.push("0x" + off.toString(16));
          else bad.push("0x" + off.toString(16) + " (no relay space)");
          continue;
        }
        const l = Interceptor.attach(site, { onEnter() {
        } });
        l.detach();
      } catch (e) {
        bad.push("0x" + off.toString(16) + " (" + String(e).slice(0, 60) + ")");
      }
    }
    try {
      Interceptor.flush();
    } catch (_) {
    }
    try {
      logNearGaps();
    } catch (e) {
      log("gap scan: " + e);
    }
    log("hook probe: " + (PROBE_SITES.length - bad.length) + "/" + PROBE_SITES.length + " ok" + (relayed.length ? "; " + relayed.length + " via relay" : "") + (bad.length ? "; cannot hook " + bad.join(",") : ""));
  }
  var gfxLive = createGfxLive({ log: (m) => log("[gfx] " + m) });
  var camera = createThirdPerson({ log: (m) => log("[cam] " + m) });
  function effectiveGfx(map) {
    const g = { ...state.gfx };
    if (map === "mp_mgl_wz2_sierra") g.tex = "Game default";
    return g;
  }
  var session = createMacSession({
    log: (m) => log("[session] " + m),
    status: (text2) => setStatus(text2),
    event: (stage, p) => {
      const s = p && (p.s || p.k || p.kind);
      if (["state", "luaCacheServed", "gfxFixed640Stats"].includes(s)) return;
      log("[" + stage + "] " + JSON.stringify(p).slice(0, 400));
    },
    storage,
    relaunch: relaunchGame,
    exitGame: quitGame,
    beforeMatch(o) {
      state.lastMap = o.map;
      const applyGfx = () => {
        try {
          gfxLive.start(effectiveGfx(o.map));
        } catch (e) {
          log("gfx start: " + e);
        }
      };
      if (session.frontendStarted && !o.fromRestart) setTimeout(applyGfx, 25e3);
      else applyGfx();
      camera.set(state.thirdPerson);
    }
  });
  var devBusy = false;
  var devLast = null;
  setInterval(() => {
    if (devBusy) return;
    const src = storage.read("wzm_lua_in.lua");
    if (src === null || src === "" || src === devLast || src.startsWith("-- done")) return;
    devLast = src;
    devBusy = true;
    session.runLua("dev", src, 3e4).then((out) => {
      storage.write("wzm_lua_out.txt", "load=" + out.load + " pcall=" + out.pcall + "\n" + String(out.result ?? out.exception ?? ""));
    }, (e) => storage.write("wzm_lua_out.txt", "ERR " + e)).finally(() => {
      devBusy = false;
    });
  }, 1e3);
  var devJs = { last: null, out: [] };
  globalThis.dlog = (s) => {
    devJs.out.push((/* @__PURE__ */ new Date()).toISOString().slice(11, 23) + " " + s);
    if (devJs.out.length > 400) devJs.out.shift();
  };
  globalThis.dflush = () => storage.write("wzm_js_out.txt", devJs.out.join("\n"));
  function devRun(name, src) {
    try {
      const r = (0, eval)(src);
      dlog(name + " -> " + String(r).slice(0, 2e3));
    } catch (e) {
      dlog(name + " ERR " + e + "\n" + (e.stack || ""));
    }
    dflush();
  }
  {
    const boot = storage.read("wzm_js_boot.js");
    if (boot) devRun("boot", boot);
  }
  setInterval(() => {
    const src = storage.read("wzm_js_in.js");
    if (src && src !== devJs.last && !src.startsWith("// done")) {
      devJs.last = src;
      devRun("in", src);
    } else if (devJs.out.length) dflush();
  }, 1e3);

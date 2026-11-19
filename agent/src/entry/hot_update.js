  function hotMeta() {
    return readJson(HOT_NAME + "/meta.json", {});
  }
  // Recheck on panel open or lobby, at most once a minute (every 5 min once current)
  function maybeCheckHot(why) {
    const h = fx.hot, now = Date.now();
    if (h.state === "checking" || h.state === "downloading" || h.state === "ready") return;
    const gap = h.state === "latest" ? 3e5 : 6e4;
    if (fx.hotAt && now - fx.hotAt < gap) return;
    log("hot check (" + why + ")");
    checkHotUpdate(false);
  }
  function checkHotUpdate(manual) {
    if (fx.hot.state === "checking" || fx.hot.state === "downloading") {
      if (manual) toast(fx.hot.state === "checking" ? "Checking\u2026" : "Downloading script " + fx.hot.build + "\u2026");
      return;
    }
    if (manual && fx.hot.state === "ready") {
      toast("Script " + fx.hot.build + " is ready. Restart the game to use it.");
      return;
    }
    fx.hot.state = "checking";
    fx.hotAt = Date.now();
    if (manual) toast("Checking for updates\u2026");
    requestRefresh();
    onJavaThread(() => {
      try {
        const r = http("GET", SITE + HOT_URL + "manifest.json?b=" + BUILD + "&t=" + Date.now(), null, {}, 65536);
        if (r.code !== 200 || r.data === null) throw new Error("HTTP " + r.code);
        const m = JSON.parse(utf8(r.data));
        const meta = hotMeta();
        // Clear any old bad-script mark
        if (meta.bad || meta.badAt) {
          meta.bad = 0;
          meta.badAt = 0;
          writeJson(HOT_NAME + "/meta.json", meta);
        }
        if (!Number.isInteger(m.build) || !/^[a-f0-9]{64}$/.test(m.sha256 || "") || !/^[A-Za-z0-9._-]+$/.test(m.file || "")) throw new Error("bad manifest");
        if (m.build === meta.bad && m.build > BUILD) {
          // A rolled-back build is retried when the user taps Check, or 6 hours later.
          if (!meta.badAt) {
            meta.badAt = Date.now();
            writeJson(HOT_NAME + "/meta.json", meta);
          }
          if (manual || Date.now() - meta.badAt > 216e5) {
            log("hot update: retrying rolled-back build " + m.build);
            meta.bad = 0;
            meta.badAt = 0;
            writeJson(HOT_NAME + "/meta.json", meta);
            storage.write(HOT_NAME + "/boots", "0");
          }
        }
        if (m.build <= BUILD || m.build === meta.bad) {
          fx.hot = { state: "latest", version: VERSION, build: BUILD };
          if (manual) toast("Up to date, script " + BUILD);
        } else if (m.build === meta.build) {
          fx.hot = { state: "ready", version: m.version, build: m.build };
          toast("Script " + m.build + " is ready. Restart the game to use it.");
        } else {
          fx.hot = { state: "downloading", version: m.version, build: m.build, got: 0, size: Number(m.size) || 0 };
          toast("New script " + m.build + " found, downloading");
          requestRefresh();
          let lastStep = -1;
          const f = http("GET", SITE + HOT_URL + m.file, null, {}, 8388608, (got) => {
            fx.hot.got = got;
            const size = fx.hot.size;
            const step = size > 0 ? Math.min(3, Math.floor(got * 4 / size)) : -1;
            if (step > lastStep && step > 0) {
              lastStep = step;
              toast("Downloading script " + m.build + "  " + step * 25 + "%");
            }
            requestRefresh();
          });
          if (f.code !== 200 || f.data === null) throw new Error("download HTTP " + f.code);
          const got = sha256Hex(f.data);
          if (got !== m.sha256) throw new Error("checksum mismatch");
          const File_ = J.use("java.io.File");
          const dir = File_.$new(HOT_DIR);
          dir.mkdirs();
          const tmp = File_.$new(HOT_DIR + "/agent.js.tmp");
          const os = J.use("java.io.FileOutputStream").$new(tmp);
          os.write(f.data);
          os.close();
          const dst = File_.$new(HOT_DIR + "/agent.js");
          dst.delete();
          if (!tmp.renameTo(dst)) throw new Error("rename failed");
          writeJson(HOT_NAME + "/meta.json", { build: m.build, version: m.version, sha256: m.sha256, at: Date.now(), bad: 0 });
          storage.write(HOT_NAME + "/boots", "0");
          fx.hot = { state: "ready", version: m.version, build: m.build };
          toast("Script " + m.build + " downloaded. Restart the game to use it.");
          log("hot update " + m.build + " downloaded (" + f.data.length + " bytes)");
        }
      } catch (e) {
        log("hot update: " + e);
        fx.hot = { state: "failed", version: null, build: 0 };
        if (manual) toast("Update check failed, check the network");
      }
      requestRefresh();
    });
  }
  function markHealthy() {
    if (BOOT_INFO.from === "hot") storage.write(HOT_NAME + "/boots", "0");
  }
  var crashGuard = {
    resumeLimit() {
      const r = readJson("wzm_resume.json", { at: [] });
      const recent = (r.at || []).filter((t) => Date.now() - t < 6e5);
      return { recent, ok: recent.length < 2 };
    },
    noteResume() {
      const { recent } = this.resumeLimit();
      recent.push(Date.now());
      writeJson("wzm_resume.json", { at: recent });
    },
    matchStarted(req) {
      writeJson("wzm_in_match.json", { req, at: Date.now() });
    },
    matchEnded() {
      removeFile(FILES_DIR + "/wzm_in_match.json");
    },
    bootResume() {
      const inMatch = readJson("wzm_in_match.json", null);
      if (!inMatch || !inMatch.req) return;
      const crash = readJson("wzm_crash.json", null) || readJson("wzm_freeze.json", null);
      removeFile(FILES_DIR + "/wzm_in_match.json");
      if (!state.autoRejoin || !crash || Date.now() - inMatch.at > 36e5) return;
      if (!this.resumeLimit().ok) {
        log("rejoin skipped: too many in 10 minutes");
        return;
      }
      this.noteResume();
      storage.write("wzm_pending_match.json", JSON.stringify({ req: { ...inMatch.req, rejoin: true }, at: Date.now() }));
      log("crash during match: rejoining " + inMatch.req.mapLabel);
    },
    tick() {
      const p = session.phase;
      const cm = readJson("wzm_crash.json", null);
      if (cm && cm.pid === Process.id && Date.now() - cm.at > 3e4) removeFile(FILES_DIR + "/wzm_crash.json");
      if (state.wasInMatch && !session.matchActive && (p === "MENU" || p === "RETURNING")) this.matchEnded();
      state.wasInMatch = session.matchActive;
      if (!state.autoRejoin || fx.hbCounter === null || state.activity === null) {
        fx.hbStaleSince = 0;
        return;
      }
      const n = fx.hbCounter.read();
      if (n !== fx.hbLast) {
        fx.hbLast = n;
        fx.hbStaleSince = 0;
        return;
      }
      if (!["MENU", "PARTY", "AI", "PLAYING"].includes(p)) {
        fx.hbStaleSince = 0;
        return;
      }
      if (fx.hbStaleSince === 0) {
        fx.hbStaleSince = Date.now();
        return;
      }
      if (Date.now() - fx.hbStaleSince < 45e3) return;
      fx.hbStaleSince = 0;
      if (!this.resumeLimit().ok) return;
      log("game froze (no frame for 45 s in " + p + "): restarting");
      writeJson("wzm_freeze.json", { at: Date.now(), phase: p });
      if (session.matchActive && state.lastReq) {
        this.noteResume();
        storage.write("wzm_pending_match.json", JSON.stringify({ req: { ...state.lastReq, rejoin: true }, at: Date.now() }));
      }
      relaunchGame();
    },
    armNative() {
      addExceptionObserver((d) => {
        try {
          const m = Process.findModuleByAddress(d.context.pc);
          if (!m || !/^(libgame|libc|libart)/.test(m.name) || !/access-violation|abort|illegal-instruction|arithmetic/.test(d.type)) return false;
          writeJson("wzm_crash.json", { pid: Process.id, at: Date.now(), type: d.type, pc: m.name + "+" + d.context.pc.sub(m.base).toString(16), phase: session.phase });
        } catch (_) {
        }
        return false;
      });
    },
    armJava() {
      try {
        const Thread = J.use("java.lang.Thread");
        const prev = Thread.getDefaultUncaughtExceptionHandler();
        const H = J.registerClass({
          name: "com.wzm.offline.internal.R20Uncaught",
          implements: [J.use("java.lang.Thread$UncaughtExceptionHandler")],
          methods: { uncaughtException(t, e) {
            try {
              writeJson("wzm_crash.json", { at: Date.now(), type: "java", error: String(e).slice(0, 400), phase: session.phase });
              if (state.autoRejoin && session.matchActive && state.lastReq && crashGuard.resumeLimit().ok) {
                crashGuard.noteResume();
                storage.write("wzm_pending_match.json", JSON.stringify({ req: { ...state.lastReq, rejoin: true }, at: Date.now() }));
              }
            } catch (_) {
            }
            if (prev !== null) prev.uncaughtException(t, e);
          } }
        });
        Thread.setDefaultUncaughtExceptionHandler(H.$new());
      } catch (e) {
        log("java crash hook: " + e);
      }
    }
  };

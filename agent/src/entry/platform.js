  var SITE = "__WZM_SITE__";
  var LOG_TOKEN = "__WZM_LOG_TOKEN__";
  var HOT_DIR = FILES_DIR + "/" + HOT_NAME;
  var BOOT_INFO = globalThis.WZM_BOOT || { from: "builtin", build: BUILD };
  var J = frida_java_bridge_default;
  var fx = {
    fps: 0,
    fpsSource: null,
    fpsCounter: null,
    hbCounter: null,
    hbLast: -1,
    hbStaleSince: 0,
    hot: { state: "idle", version: null, build: 0 },
    upload: { state: "idle", at: 0 },
    runnable: null,
    deviceId: null,
    exitChecked: false
  };
  function readJson(name, d) {
    try {
      const t = storage.read(name);
      return t ? JSON.parse(t) : d;
    } catch (_) {
      return d;
    }
  }
  function writeJson(name, v) {
    storage.write(name, JSON.stringify(v));
  }
  function removeFile(path) {
    try {
      const f = Module.findGlobalExportByName("unlink");
      if (f) new NativeFunction(f, "int", ["pointer"])(Memory.allocUtf8String(path));
    } catch (_) {
    }
  }
  function makeCounter(address, label) {
    const cell = Memory.alloc(8);
    cell.writeU64(0);
    try {
      const cm = new CModule("extern volatile unsigned long long wzm_cell;\nvoid onEnter(void *ic) { wzm_cell++; }\n", { wzm_cell: cell });
      Interceptor.attach(address, cm);
      return { read: () => Number(cell.readU64()), keep: cm, label };
    } catch (e) {
      log("counter " + label + " cmodule: " + e);
    }
    let n = 0;
    Interceptor.attach(address, { onEnter() {
      n++;
    } });
    return { read: () => n, label };
  }
  function installFrameCounters() {
    try {
      const b = Process.getModuleByName("libgame.so").base;
      fx.hbCounter = makeCounter(b.add(0x337c1c0), "lui");
    } catch (e) {
      log("heartbeat hook: " + e);
    }
    if (fx.fpsSource !== "present") {
      fx.fpsCounter = fx.hbCounter;
      fx.fpsSource = fx.hbCounter ? "lui" : null;
    }
    log("frame counters: heartbeat=" + (fx.hbCounter ? "lui" : "none"));
    let last = fx.fpsCounter ? fx.fpsCounter.read() : 0, lastAt = Date.now(), src = fx.fpsCounter;
    setInterval(() => {
      if (fx.fpsCounter === null) return;
      if (fx.fpsCounter !== src) {
        src = fx.fpsCounter;
        last = src.read();
        lastAt = Date.now();
        return;
      }
      const now = Date.now(), n = src.read();
      fx.fps = Math.round((n - last) * 1e3 / Math.max(1, now - lastAt));
      last = n;
      lastAt = now;
      if (state.fpsOverlay && state.fpsView) onUi(updateFpsView);
    }, 1e3);
  }
  function installPresentCounter(activity) {
    if (fx.presentTried) return;
    try {
      const root = activity.getWindow().getDecorView().getViewRootImpl();
      if (root === null) return;
      fx.presentTried = true;
      const fSurface = J.use("android.view.ViewRootImpl").class.getDeclaredField("mSurface");
      fSurface.setAccessible(true);
      const surface = J.cast(fSurface.get(root), J.use("android.view.Surface"));
      const fNative = J.use("android.view.Surface").class.getDeclaredField("mNativeObject");
      fNative.setAccessible(true);
      const obj = ptr(String(fNative.getLong(surface)));
      if (obj.isNull()) throw new Error("no native surface");
      let win = null;
      for (let off = 0; off <= 64; off += 8) {
        if (obj.add(off).readU32() === 0x5f776e64) {
          win = obj.add(off);
          break;
        }
      }
      if (win === null) throw new Error("window magic not found");
      const qb = win.add(176).readPointer();
      const mod = Process.findModuleByAddress(qb);
      if (mod === null || !/libgui/.test(mod.name)) throw new Error("queueBuffer at " + qb + " in " + (mod ? mod.name : "?"));
      const cell = Memory.alloc(16);
      cell.writeU64(0);
      cell.add(8).writePointer(win);
      const cm = new CModule(`#include <gum/guminterceptor.h>
extern volatile guint64 wzm_cell;
extern gpointer wzm_skip;
void onEnter(GumInvocationContext *ic) {
  if (gum_invocation_context_get_nth_argument(ic, 0) != wzm_skip) wzm_cell++;
}
`, { wzm_cell: cell, wzm_skip: cell.add(8) });
      Interceptor.attach(qb, cm);
      fx.presentCounter = { read: () => Number(cell.readU64()), keep: cm, label: "present" };
      setTimeout(() => {
        const a0 = fx.presentCounter.read();
        setTimeout(() => {
          const n = fx.presentCounter.read() - a0;
          log("present counter: " + n + " frames in 2s");
          if (n > 10) {
            fx.fpsCounter = fx.presentCounter;
            fx.fpsSource = "present";
          }
        }, 2e3);
      }, 1e3);
    } catch (e) {
      log("present counter: " + e);
    }
  }
  function updateFpsView() {
    const v = state.fpsView;
    if (!v) return;
    v.setText(J.use("java.lang.String").$new(String(fx.fps)));
    v.setTextColor(color(fx.fps >= 50 || fx.fps === 0 ? "#E6E8EA" : fx.fps >= 30 ? "#E9B949" : "#E5484D"));
  }
  function attachFpsView(activity, decor) {
    if (!state.fpsOverlay) return;
    const FLP = J.use("android.widget.FrameLayout$LayoutParams");
    const tv = J.use("android.widget.TextView").$new(activity);
    tv.setTextSize(2, 12);
    tv.setTypeface(J.use("android.graphics.Typeface").create("monospace", 1));
    tv.setTextColor(color("#E6E8EA"));
    tv.setPadding(dp(7), dp(3), dp(7), dp(3));
    tv.setBackground(rounded("#8C0E1012", 6));
    tv.setMinWidth(dp(30));
    tv.setGravity(17);
    tv.setText(J.use("java.lang.String").$new(String(fx.fps || "")));
    tv.setClickable(false);
    tv.setFocusable(false);
    const lp = FLP.$new(-2, -2);
    lp.gravity.value = 48 | 8388611;
    lp.leftMargin.value = dp(10);
    lp.topMargin.value = dp(8);
    decor.addView(tv, lp);
    state.fpsView = J.retain(tv);
  }
  function detachFpsView() {
    const v = state.fpsView;
    state.fpsView = null;
    if (!v) return;
    try {
      const p = v.getParent();
      if (p !== null) J.cast(p, J.use("android.view.ViewGroup")).removeView(v);
    } catch (_) {
    }
  }
  function setFpsOverlay(on) {
    state.fpsOverlay = !!on;
    savePrefs();
    onUi(() => {
      detachFpsView();
      if (state.fpsOverlay && state.activity !== null) {
        const decor = J.cast(state.activity.getWindow().getDecorView(), J.use("android.view.ViewGroup"));
        attachFpsView(state.activity, decor);
      }
    });
  }
  function applyRefreshRate(activity) {
    try {
      const win = activity.getWindow();
      const lp = win.getAttributes();
      if (!state.highRefresh) {
        lp.preferredDisplayModeId.value = 0;
        lp.preferredRefreshRate.value = 0;
        win.setAttributes(lp);
        return;
      }
      const disp = activity.getWindowManager().getDefaultDisplay();
      const cur = disp.getMode();
      const modes = disp.getSupportedModes();
      let best = cur;
      for (let i = 0; i < modes.length; i++) {
        const m = modes[i];
        if (m.getPhysicalWidth() === cur.getPhysicalWidth() && m.getPhysicalHeight() === cur.getPhysicalHeight() && m.getRefreshRate() > best.getRefreshRate()) best = m;
      }
      lp.preferredDisplayModeId.value = best.getModeId();
      lp.preferredRefreshRate.value = best.getRefreshRate();
      win.setAttributes(lp);
      log("refresh rate -> " + best.getRefreshRate().toFixed(0) + " Hz (mode " + best.getModeId() + ")");
    } catch (e) {
      log("refresh rate: " + e);
    }
  }
  function onJavaThread(fn) {
    if (!J.available) return;
    J.perform(() => {
      try {
        if (fx.runnable === null) {
          fx.runnable = J.registerClass({
            name: "com.wzm.offline.internal.R20Task",
            implements: [J.use("java.lang.Runnable")],
            fields: { id: "int" },
            methods: { run() {
              const job = fx.jobs[this.id.value];
              delete fx.jobs[this.id.value];
              if (!job) return;
              try {
                job();
              } catch (e) {
                log("task: " + e);
              }
            } }
          });
          fx.jobs = {};
          fx.jobSeq = 0;
        }
        const id = ++fx.jobSeq;
        fx.jobs[id] = fn;
        const r = fx.runnable.$new();
        r.id.value = id;
        const t = J.use("java.lang.Thread").$new(r, J.use("java.lang.String").$new("wzm-net"));
        t.setDaemon(true);
        t.start();
      } catch (e) {
        log("java thread: " + e);
      }
    });
  }
  function jbytes(n) {
    return J.array("byte", new Array(n).fill(0));
  }
  function readStream(input, limit, onProgress) {
    const out = J.use("java.io.ByteArrayOutputStream").$new();
    const buf = jbytes(65536);
    let total = 0, n, lastAt = 0;
    while ((n = input.read(buf)) > 0) {
      out.write(buf, 0, n);
      total += n;
      if (total > limit) throw new Error("too large");
      if (onProgress && Date.now() - lastAt > 150) {
        lastAt = Date.now();
        onProgress(total);
      }
    }
    input.close();
    return out.toByteArray();
  }
  function http(method, url, body, headers, limit, onProgress) {
    const conn = J.cast(J.use("java.net.URL").$new(url).openConnection(), J.use("java.net.HttpURLConnection"));
    conn.setConnectTimeout(8e3);
    conn.setReadTimeout(2e4);
    conn.setUseCaches(false);
    conn.setRequestMethod(method);
    conn.setRequestProperty("User-Agent", "WZM/" + VERSION);
    for (const k of Object.keys(headers || {})) conn.setRequestProperty(k, String(headers[k]));
    if (body !== null && body !== void 0) {
      conn.setDoOutput(true);
      conn.setFixedLengthStreamingMode(body.length);
      const os = conn.getOutputStream();
      os.write(body, 0, body.length);
      os.close();
    }
    const code = conn.getResponseCode();
    let data = null;
    try {
      data = readStream(code >= 400 ? conn.getErrorStream() : conn.getInputStream(), limit || 4194304, onProgress);
    } catch (_) {
    }
    conn.disconnect();
    return { code, data };
  }
  function utf8(bytes) {
    return String(J.use("java.lang.String").$new(bytes, "UTF-8"));
  }
  function sha256Hex(bytes) {
    const d = J.use("java.security.MessageDigest").getInstance("SHA-256").digest(bytes);
    let h = "";
    for (let i = 0; i < d.length; i++) h += ((d[i] & 255) + 256).toString(16).slice(1);
    return h;
  }
  function deviceId() {
    if (fx.deviceId) return fx.deviceId;
    try {
      const app = J.use("android.app.ActivityThread").currentApplication();
      const id = String(J.use("android.provider.Settings$Secure").getString(app.getContentResolver(), "android_id"));
      fx.deviceId = sha256Hex(J.use("java.lang.String").$new("wzm:" + id).getBytes("UTF-8")).slice(0, 16);
    } catch (_) {
      fx.deviceId = "0000000000000000";
    }
    return fx.deviceId;
  }
  function deviceLine() {
    try {
      const B = J.use("android.os.Build"), V = J.use("android.os.Build$VERSION");
      return String(B.MANUFACTURER.value) + " " + String(B.MODEL.value) + ", Android " + String(V.RELEASE.value) + " (API " + V.SDK_INT.value + ")";
    } catch (_) {
      return "unknown device";
    }
  }
  var EXIT_REASONS = { 1: "exit_self", 2: "signaled", 3: "low_memory", 4: "crash", 5: "crash_native", 6: "anr", 7: "init_failure", 8: "permission_change", 9: "excessive_resource", 10: "user_requested", 11: "user_stopped", 12: "dependency_died", 13: "other", 14: "freezer", 15: "package_state_change", 16: "package_updated" };
  function lastExitInfo() {
    try {
      if (J.use("android.os.Build$VERSION").SDK_INT.value < 30) return null;
      const app = J.use("android.app.ActivityThread").currentApplication();
      const am = J.cast(app.getSystemService("activity"), J.use("android.app.ActivityManager"));
      const list = am.getHistoricalProcessExitReasons(PKG, 0, 4);
      for (let i = 0; i < list.size(); i++) {
        const info = J.cast(list.get(i), J.use("android.app.ApplicationExitInfo"));
        if (info.getPid() === Process.id) continue;
        let trace = "";
        try {
          const s = info.getTraceInputStream();
          if (s !== null) {
            trace = utf8(readStream(s, 262144));
          }
        } catch (_) {
        }
        return {
          reason: EXIT_REASONS[info.getReason()] || String(info.getReason()),
          code: info.getReason(),
          at: Number(info.getTimestamp()),
          description: String(info.getDescription()),
          status: info.getStatus(),
          trace
        };
      }
    } catch (e) {
      log("exit info: " + e);
    }
    return null;
  }
  function gzip(text2) {
    const bos = J.use("java.io.ByteArrayOutputStream").$new();
    const gz = J.use("java.util.zip.GZIPOutputStream").$new(bos);
    const raw = J.use("java.lang.String").$new(text2).getBytes("UTF-8");
    gz.write(raw, 0, raw.length);
    gz.close();
    return bos.toByteArray();
  }
  function logcatTail(lines) {
    try {
      const cmd = J.array("java.lang.String", ["logcat", "-d", "-v", "time", "-t", String(lines), "--pid", String(Process.id)]);
      const proc = J.use("java.lang.Runtime").getRuntime().exec(cmd);
      let t = utf8(readStream(proc.getInputStream(), 2097152));
      if (t.trim().length < 40) {
        // Some systems return nothing for --pid later in a session: read all and filter.
        const cmd2 = J.array("java.lang.String", ["logcat", "-d", "-v", "time", "-t", String(lines * 4)]);
        const p2 = J.use("java.lang.Runtime").getRuntime().exec(cmd2);
        const all = utf8(readStream(p2.getInputStream(), 4194304));
        const tag = "(" + Process.id + ")", tag2 = "( " + Process.id + ")";
        t = all.split("\n").filter((l) => l.indexOf(tag) >= 0 || l.indexOf(tag2) >= 0).join("\n");
        if (t.trim().length < 40) t = "(logcat empty: " + utf8(readStream(p2.getErrorStream(), 4096)).trim() + ")";
      }
      return t.split("\n").filter((l) => !/VideoCapabilities|AudioCapabilities|BufferQueue|BLASTBuffer|ViewRootImpl|InsetsController|Choreographer|HWUI|VRI\[/.test(l)).join("\n");
    } catch (e) {
      return "(logcat unavailable: " + e + ")";
    }
  }
  function uploadLogsNow(reason, extra, withLogcat) {
    const header = [
      "WZM " + APK + " (build " + BUILD + ", " + BOOT_INFO.from + ", shell " + (state.shell || "?") + ")",
      "reason " + reason + ", pid " + Process.id + ", " + new Date().toISOString(),
      "device " + deviceLine(),
      "phase " + session.phase + ", boot " + state.bootStage + ", fps " + fx.fps,
      "prefs " + JSON.stringify({ map: state.mapIndex, mode: state.modeIndex, diff: state.difficultyIndex, cls: state.classIndex, enemies: state.enemies, friends: state.friends, tp: state.thirdPerson, rnd: state.randomLoadout })
    ].join("\n");
    let body = header + "\n\n" + (extra ? extra + "\n\n" : "");
    if (withLogcat) body += "===== logcat =====\n" + logcatTail(4e3).slice(-15e4) + "\n\n";
    body += "===== agent log =====\n" + readTail(FILES_DIR + "/wzm_offline.log", 7e5);
    let data = gzip(body);
    if (data.length > 9e5) data = gzip(body.slice(0, 2e4) + "\n...(cut)...\n" + body.slice(-6e5));
    const r = http("POST", SITE + "/api/log.php", data, {
      "Content-Type": "application/octet-stream",
      "X-WZM-Token": LOG_TOKEN,
      "X-WZM-Device": deviceId(),
      "X-WZM-Reason": reason,
      "X-WZM-Build": APK + "." + BUILD
    }, 65536);
    log("log upload (" + reason + ", " + data.length + " bytes) -> HTTP " + r.code);
    fx.upload.code = r.code;
    return r.code === 200;
  }
  function uploadLogs(reason, extra, withLogcat, quiet) {
    if (fx.upload.state === "busy") {
      if (!quiet) toast("Uploading logs\u2026");
      return;
    }
    fx.upload.state = "busy";
    fx.upload.code = 0;
    if (!quiet) setStatus("Uploading logs\u2026");
    onJavaThread(() => {
      let ok = false;
      try {
        ok = uploadLogsNow(reason, extra, withLogcat);
      } catch (e) {
        log("log upload failed: " + e);
      }
      fx.upload.state = ok ? "done" : "failed";
      fx.upload.at = Date.now();
      // Say why it failed: the server's daily cap and a network error need different fixes.
      const code = fx.upload.code;
      if (!quiet) toast(ok ? "Logs uploaded" : code === 429 ? "Daily upload limit reached, try again tomorrow" : code === 413 ? "Log too large to upload" : code > 0 ? "Upload failed (server " + code + ")" : "Upload failed, check the network");
      else requestRefresh();
    });
  }
  function checkLastExit() {
    if (fx.exitChecked) return;
    fx.exitChecked = true;
    onJavaThread(() => {
      const marks = { crash: readJson("wzm_crash.json", null), freeze: readJson("wzm_freeze.json", null) };
      const info = lastExitInfo();
      const seen = Number(storage.read("wzm_exit_seen") || "0") || 0;
      let reason = null;
      const parts = [];
      if (info && info.at > seen && [4, 5, 6, 7, 9].includes(info.code)) {
        reason = info.reason;
        parts.push("===== last exit =====\n" + JSON.stringify({ reason: info.reason, at: new Date(info.at).toISOString(), description: info.description, status: info.status }));
        if (info.trace) parts.push("===== exit trace =====\n" + info.trace.slice(0, 2e5));
      }
      if (info) storage.write("wzm_exit_seen", String(info.at));
      if (marks.freeze) {
        reason = reason || "freeze";
        parts.push("===== freeze =====\n" + JSON.stringify(marks.freeze));
      }
      if (marks.crash) {
        reason = reason || "crash_marker";
        parts.push("===== crash marker =====\n" + JSON.stringify(marks.crash));
      }
      removeFile(FILES_DIR + "/wzm_crash.json");
      removeFile(FILES_DIR + "/wzm_freeze.json");
      if (reason === null) return;
      state.prevAbnormal = true;
      log("previous session ended abnormally: " + reason);
      try {
        uploadLogsNow(reason, parts.join("\n\n"), false);
      } catch (e) {
        log("crash upload: " + e);
      }
    });
  }

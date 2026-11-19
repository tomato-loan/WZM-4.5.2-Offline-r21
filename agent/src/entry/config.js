  // entry.js
  // VERSION is the panel label; hot updates compare BUILD only
  var VERSION = "r21";
  // APK flavour, set by the loader
  var APK = typeof globalThis.WZM_APK === "string" ? globalThis.WZM_APK : VERSION;
  var BUILD = 2516;
  // True only in the test APK: updates from hot/test/, data in wzm_hot_test
  var TEST = globalThis.WZM_CHANNEL === "test";
  var HOT_NAME = TEST ? "wzm_hot_test" : "wzm_hot";
  var HOT_URL = TEST ? "/hot/test/" : "/hot/";
  var PKG = "com.activision.callofduty.warzone";
  var GAME_ACTIVITY = "com.activision.game.MainActivity";
  var FILES_DIR = "/data/user/0/" + PKG + "/files";
  var UI_AFTER_MS = 2e4;
  var MAINMENU_PROBE = "local W=rawget(_G,'_WZM'); local L=rawget(_G,'LUI'); if W and W.play == true and L and L.primaryRoot then return 'MAINMENU_READY' end return 'WAIT_MAINMENU'";
  var MAINMENU_RECOVERY_PROBE = `local L=rawget(_G,'LUI')
local root=L and L.primaryRoot
if not root then return 'WAIT_MAINMENU' end
local remaining=512
local function hasPlay(e,d)
  if not e or d>12 or remaining<=0 then return false end
  remaining=remaining-1
  if tostring(e.id)=='xhash: #x0d6362796dd5f31d1' then return true end
  local c=e:getFirstChild()
  while c and remaining>0 do
    remaining=remaining-1
    if hasPlay(c,d+1) then return true end
    c=c:getNextSibling()
  end
  return false
end
local ok,found=pcall(hasPlay,root,0)
return ok and found and 'MAINMENU_PLAY_PRESENT' or 'WAIT_MAINMENU'`;
  var androidLog = null;
  try {
    const w = Module.findGlobalExportByName("__android_log_write");
    if (w) androidLog = new NativeFunction(w, "int", ["int", "pointer", "pointer"]);
  } catch (_) {
  }
  var LOG_TAG = Memory.allocUtf8String("WZM");
  var logFile = null;
  function openLog() {
    if (logFile !== null) return logFile;
    try {
      logFile = new File(FILES_DIR + "/wzm_offline.log", "a");
    } catch (_) {
      logFile = false;
    }
    return logFile;
  }
  function log(message) {
    const text2 = String(message).slice(0, 900);
    try {
      if (androidLog) androidLog(4, LOG_TAG, Memory.allocUtf8String(text2));
    } catch (_) {
    }
    try {
      const f = openLog();
      if (f) {
        f.write((/* @__PURE__ */ new Date()).toISOString().slice(11, 23) + " " + text2 + "\n");
        f.flush();
      }
    } catch (_) {
    }
  }
  log("==== WZM offline " + APK + " agent loaded, pid " + Process.id);
  try {
    const st = File.readAllText("/proc/self/stat").split(") ")[1].split(" ");
    const ts = Memory.alloc(16);
    new NativeFunction(Module.getGlobalExportByName("clock_gettime"), "int", ["int", "pointer"])(7, ts);
    const up = ts.readS64().toNumber() + ts.add(8).readS64().toNumber() / 1e9;
    const age = up - parseInt(st[19], 10) / 100;
    let lastExit = 0;
    try {
      lastExit = parseInt(File.readAllText(FILES_DIR + "/wzm_last_exit") || "0", 10) || 0;
    } catch (_) {
    }
    log("process age at agent load " + age.toFixed(1) + " s" + (lastExit ? ", " + Math.round((Date.now() - lastExit) / 1e3) + " s since last exit from panel" : ""));
  } catch (e) {
    log("process age: " + e);
  }
  var storage = {
    read(name) {
      try {
        return File.readAllText(FILES_DIR + "/" + name);
      } catch (_) {
        return null;
      }
    },
    write(name, text2) {
      try {
        const f = new File(FILES_DIR + "/" + name, "w");
        f.write(text2);
        f.flush();
        f.close();
        return true;
      } catch (e) {
        log("storage write " + name + ": " + e);
        return false;
      }
    }
  };

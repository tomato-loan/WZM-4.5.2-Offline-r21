  function randomLoadoutLua(cls, seed) {
    return "local cls=" + cls + " local seed=" + seed + "\n" + RANDOM_LOADOUT_BODY;
  }
  var RANDOM_LOADOUT_BODY = `local W=rawget(_G,'WEAPON') local PD=rawget(_G,'PLAYER_DATA') local pdo
for k,v in pairs(PD or {}) do if tostring(k):find('08b73907b55c4d71',1,true) then pdo=v end end
if type(pdo)~='function' or type(W)~='table' then return 'random: no data' end
local skip={'knife','pickaxe','chainsaw','spear','launcher','shield','melee','katana','baton','kali','sword','hammer','fist','club','base','rpg','jokr','strela','pila','riot','dual','axe','sai'}
local prim,sec={}, {}
for k,v in pairs(W) do
  local n=tostring(k) local l=n:lower()
  if n:sub(-6)=='LootID' and type(v)=='number' and v>0 then
    if l:find('pistol',1,true) then sec[#sec+1]=v else
      local bad=false for _,s in ipairs(skip) do if l:find(s,1,true) then bad=true break end end
      if not bad then prim[#prim+1]=v end
    end
  end
end
table.sort(prim) table.sort(sec)
if #prim==0 then return 'random: no weapons' end
local x=seed
local function pick(t) x=(x*1103515245+12345)%2147483648 return t[(x%#t)+1] end
local p=pick(prim) local s=#sec>0 and pick(sec) or nil
local bak=rawget(_G,'WZM_RAND_BAK') or {} rawset(_G,'WZM_RAND_BAK',bak)
local n=0
for _,g in ipairs({3,4,6}) do
  local ok,root=pcall(pdo,0,g)
  if ok and root~=nil then
    local ok2,l=pcall(function() return root.loadouts[cls] end)
    if ok2 and l~=nil then
      local w0,w1=l.weaponSetups[0].weaponLootID,l.weaponSetups[1].weaponLootID
      local key=g..':'..cls
      if bak[key]==nil then local a1,v0=pcall(function() return w0:get() end) local a2,v1=pcall(function() return w1:get() end) if a1 and a2 then bak[key]={v0,v1} end end
      pcall(function() w0:set(p) end)
      if s then pcall(function() w1:set(s) end) end
      n=n+1
    end
  end
end
return 'random: '..n..' p='..tostring(p)..' s='..tostring(s)..' of '..#prim..'/'..#sec`;
  var RANDOM_RESTORE_LUA = `local bak=rawget(_G,'WZM_RAND_BAK') if not bak then return 'random restore: none' end
local PD=rawget(_G,'PLAYER_DATA') local pdo
for k,v in pairs(PD or {}) do if tostring(k):find('08b73907b55c4d71',1,true) then pdo=v end end
if type(pdo)~='function' then return 'random restore: no pdo' end
local n=0
for key,v in pairs(bak) do
  local g,c=key:match('(%d+):(%d+)')
  local ok,root=pcall(pdo,0,tonumber(g))
  if ok and root~=nil then pcall(function() local l=root.loadouts[tonumber(c)] l.weaponSetups[0].weaponLootID:set(v[1]) l.weaponSetups[1].weaponLootID:set(v[2]) n=n+1 end) end
end
rawset(_G,'WZM_RAND_BAK',nil)
return 'random restore: '..n`;
  try {
    crashGuard.bootResume();
  } catch (e) {
    log("rejoin check: " + e);
  }
  setInterval(() => {
    try {
      if (session.matchActive) {
        const r = state.lastReq || session.snapshot().req;
        if (r && !state.lastReq) state.lastReq = r;
        if (r && !state.markerWritten) {
          state.markerWritten = true;
          crashGuard.matchStarted(r);
        }
      } else if (state.markerWritten && session.phase === "MENU") state.markerWritten = false;
      crashGuard.tick();
    } catch (e) {
      log("guard: " + e);
    }
  }, 5e3);
  function plog(tag, text2) {
    const t = String(text2);
    for (let i = 0; i < t.length && i < 6e4; i += 800) log("[probe] " + tag + " " + t.slice(i, i + 800));
  }
  globalThis.wzmProbe = {
    log: (s) => plog("js", s),
    runLua: (name, src, ms) => session.runLua(name, src, ms || 3e4),
    java: frida_java_bridge_default,
    filesDir: FILES_DIR,
    pkg: PKG
  };
  function bootToast(text2) {
    if (!frida_java_bridge_default.available) return;
    frida_java_bridge_default.perform(() => frida_java_bridge_default.scheduleOnMainThread(() => {
      try {
        const app = frida_java_bridge_default.use("android.app.ActivityThread").currentApplication();
        frida_java_bridge_default.use("android.widget.Toast").makeText(app, frida_java_bridge_default.use("java.lang.String").$new(text2), 1).show();
      } catch (e) {
        log("toast: " + e);
      }
    }));
  }
  function clearAppCache() {
    try {
      const J2 = frida_java_bridge_default;
      const app = J2.use("android.app.ActivityThread").currentApplication();
      const del = (f) => {
        const kids = f.listFiles();
        if (kids !== null) for (let i = 0; i < kids.length; i++) {
          const k = kids[i];
          if (k.isDirectory()) del(k);
          k.delete();
        }
      };
      del(app.getCacheDir());
      log("app cache cleared");
    } catch (e) {
      log("cache clear: " + e);
    }
  }
  function quitGame() {
    log("exiting game process (user starts it again)");
    if (!frida_java_bridge_default.available) return;
    frida_java_bridge_default.perform(() => frida_java_bridge_default.scheduleOnMainThread(() => {
      try {
        if (state.activity !== null) state.activity.finishAndRemoveTask();
      } catch (e) {
        log("exit finish: " + e);
      }
      // Give the game its onPause/onStop/onDestroy and native shutdown before the process ends.
      storage.write("wzm_last_exit", String(Date.now()));
      setTimeout(() => frida_java_bridge_default.perform(() => frida_java_bridge_default.use("java.lang.Runtime").getRuntime().exit(0)), 6e3);
    }));
  }
  // Double tap to restart, so a stray touch mid-match does nothing
  var packTapAt = 0;
  function openLauncher() {
    if (Date.now() - packTapAt > 4e3) {
      packTapAt = Date.now();
      toast("Tap again to restart the game");
      return;
    }
    if (detectShell() !== "launcher") return;
    if (storage.write("wzm_open_launcher", "1")) relaunchGame();
  }
  function relaunchGame() {
    log("relaunching game process");
    if (!frida_java_bridge_default.available) return;
    frida_java_bridge_default.perform(() => frida_java_bridge_default.scheduleOnMainThread(() => {
      try {
        const app = frida_java_bridge_default.use("android.app.ActivityThread").currentApplication();
        const Intent = frida_java_bridge_default.use("android.content.Intent");
        const launch = app.getPackageManager().getLaunchIntentForPackage(PKG);
        const restart = Intent.makeRestartActivityTask(launch.getComponent());
        const ctx = state.activity !== null ? state.activity : app;
        if (state.activity === null) restart.addFlags(268435456);
        ctx.startActivity(restart);
      } catch (e) {
        log("relaunch start: " + e);
      }
      frida_java_bridge_default.use("java.lang.Runtime").getRuntime().exit(0);
    }));
  }

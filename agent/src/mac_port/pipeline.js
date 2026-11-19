  // mac_port/pipeline.js
  var MAPS = Object.freeze([
    { id: "nuketown", label: "Nuketown", native: "mp_mgl_nuketown" },
    { id: "crash", label: "Crash", native: "mp_mgl_crash2" },
    { id: "verdansk", label: "Verdansk", native: "mp_mgl_wz2_sierra" },
    { id: "hardhat", label: "Hardhat", native: "mp_mgl_hardhat" },
    { id: "slaughterhouse", label: "Slaughterhouse", native: "mp_mgl_slaughterhouse" },
    { id: "downtown", label: "Downtown", native: "mp_mgl_ftue_downtown" },
    { id: "rebirth", label: "Rebirth Island", native: "mp_mgl_escape4" }
  ]);
  var MODES = Object.freeze([
    { id: "tdm", label: "Team Deathmatch", native: "0x3f9bd6e4038d651d" },
    { id: "domination", label: "Domination", native: "0x6cec28f740df15db" },
    { id: "hardpoint", label: "Hardpoint", native: "0x7727d380d55d0e58" },
    { id: "kill_confirmed", label: "Kill Confirmed", native: "0x39e8297d7f7df31d" },
    { id: "sd", label: "Search & Destroy", native: "0x1dbcd710fe215368" },
    { id: "frontline", label: "Frontline", native: "0x7aa5ae4c378e7c80" }
  ]);
  var DIFFICULTIES = Object.freeze(["Recruit", "Regular", "Hardened", "Veteran"]);
  var LUA_CLIENT_FENCE_RESTORE = "local S=rawget(_G,'WZM_CLIENT_FENCE') if S and S.orig then Fences[S.key]=S.orig S.orig=nil return 'CLIENT_CONNECT restored' end return 'client fence not installed'";
  var LUA_UNLOCKS_OFF = "local n=0 for _,g in ipairs({'WZM_UNLOCK','WZM_UNLOCK_EXT','WZM_UNLOCK_LVL'}) do local S=rawget(_G,g) if S and S.restore then S.restore() n=n+1 end end return 'unlock overrides restored: '..n";
  var LUA_GEAR_WATCH = "local S=rawget(_G,'WZM_WDEF') if not S then S={n=0} rawset(_G,'WZM_WDEF',S) end if not S.installed then local k,q for kk,v in pairs(Fences) do if tostring(kk):find('b06c6d08978b8c65',1,true) then k,q=kk,v end end if not q then return 'no fence query' end S.installed=true Fences[k]=function(c,name,...) if name=='WEAPON_DEF' then S.n=S.n+1 end return q(c,name,...) end end return 'gear watch '..S.n";
  var LUA_GEAR_POLL = "local S=rawget(_G,'WZM_WDEF') if not S or not S.installed then return '-1' end return tostring(S.n)";
  var PARTY_ENV = "globalThis.WZM_BOT_ENV={partyMembers:true,teamFields:false,count:2,team:1,calls:2,friends:0};\n";
  var LUA_SKIP_REARM_HEAD = `do
  local S = rawget(_G, 'SOCIAL')
  local key
  for k in pairs(S or {}) do if tostring(k) == 'xhash: #x0166b1673577a0458' then key = k end end
  local orig = key and rawget(S, key)
  if orig and rawget(_G, 'WZM_SOCIALFIX') ~= orig then
    local wrapped = function(...)
      local a, b = orig(...)
      if a ~= nil then
        local real = a
        a = setmetatable({}, {__index = function(_, k2)
          if k2 == 'GetValue' then return function(_, c) local v = real:GetValue(c); if v == nil then return 0 end return v end end
          local v = real[k2]
          if type(v) == 'function' then return function(_, ...) return v(real, ...) end end
          return v
        end})
      end
      return a, b
    end
    rawset(S, key, wrapped)
    rawset(_G, 'WZM_SOCIALFIX', wrapped)
  end
end
rawset(_G, '_WZM', nil)
`;
  var LUA_ACTIVE_LOADOUT = `local PD=rawget(_G,'PLAYER_DATA');local core
for k,v in pairs(PD or {}) do if tostring(k):find('08b73907b55c4d71',1,true) then core=v end end
if type(core)~='function' then return 'no core' end
local L=rawget(_G,'LOOT');local refOf
for k,f in pairs(L or {}) do if tostring(k):find('c82265f889a5eb28',1,true) then refOf=f end end
local function nm(get)
  local ok,v=pcall(function() return get():get() end)
  if not ok then return '?' end
  if refOf then local a,r=pcall(refOf,v); if a and r~=nil then return tostring(r) end end
  return tostring(v)
end
local out={}
for _,gn in ipairs({'RankedLoadouts','WZRankedLoadouts','PrivateLoadouts','WZPrivateLoadouts'}) do
  local ok,r=pcall(core,0,CoD.StatsGroup[gn])
  if ok and r then
    local t={}
    for i=0,4 do
      local a,l=pcall(function() return r.loadouts[i] end)
      if a and l~=nil then t[#t+1]=(i+1)..':'..nm(function() return l.weaponSetups[0].weaponLootID end)..'/'..nm(function() return l.weaponSetups[1].weaponLootID end) end
    end
    out[#out+1]=gn..' '..table.concat(t,' ')
  end
end
return table.concat(out,' | ')
`;
  var LUA_TIMEOUTS = { fence: 1e4, seed: 15e3, ext: 15e3, level: 15e3, open: 2e4, restore: 6e4 };
  function createMacSession({
    log: log2 = () => {
    },
    status = () => {
    },
    event = () => {
    },
    storage: storage2 = null,
    relaunch = null,
    exitGame = null,
    beforeMatch = () => {
    }
  } = {}) {
    let phase = "IDLE";
    let busy = null;
    let host = null, party = null, creator = null, guard = null, previewGuard = null;
    let unlocked = false, seeded = false;
    let catalogCountBefore = null;
    let catalogRegistered = false;
    let frontendStarted = false, playButtonFixed = false, gearAfterRoom = false;
    // Chain mode: keep playing in the same process (no exit after a match or Gear Up).
    let hostUsedForMatch = false, chainWatch = null;
    // A chained match that crashed the game counts as a failure on the next launch.
    if (storage2 && storage2.read("wzm_chain_pending3") === "1") {
      storage2.write("wzm_chain_pending3", "0");
      const f0 = parseInt(storage2.read("wzm_chain_fail3") || "0", 10) + 1;
      storage2.write("wzm_chain_fail3", String(f0));
      log2("chain: last chained match crashed (fail " + f0 + ")");
    }
    // A match started while the Gear Up 3D room is loaded crashes inside the engine (libgame+4d597a0,
    // objects of the room already freed).
    const roomBlocksChain = () => frontendStarted && !hostUsedForMatch && !ROOM_INPLACE && !(storage2 && storage2.read("wzm_chain_room"));
    const chainOn = () => {
      if (!(storage2 && storage2.read("wzm_chain_on"))) return false;
      const f = parseInt(storage2 && storage2.read("wzm_chain_fail3") || "0", 10);
      return !(f >= 2);
    };
    const ROOM_INPLACE = !!(storage2 && storage2.read("wzm_room_inplace"));
    let aiRetries = 0;
    let profileReady = false;
    const retired = [];
    let wasInWorld = false, menuWatch = null, matchCount = 0, hostClass = 0;
    let req = null;
    let snapTimer = null, keeperTimer = null, keeperTicks = 0;
    let lastSnap = null;
    let inWorld = false;
    const queue = [];
    let draining = false;
    function menuHook() {
      try {
        if (globalThis.wzmMenuHook) return;
        let nMs = 0;
        globalThis.wzmMenuHook = Interceptor.attach(Process.getModuleByName("libgame.so").base.add(0x21cca38), { onEnter(a) {
          if (nMs >= 80) return; nMs++;
          let nm = "?", raw = "";
          try { nm = a[1].readUtf8String(48); } catch (e) {}
          try { raw = Array.from(new Uint8Array(a[1].readByteArray(16))).map((v) => (v < 16 ? "0" : "") + v.toString(16)).join(""); } catch (e) {}
          const sp = globalThis.wzmSpawnT ? ((Date.now() - globalThis.wzmSpawnT) / 1e3).toFixed(1) + "s after spawn" : "before spawn";
          log2("menu send " + nMs + ": a0=" + a[0] + " a1=" + a[1] + " " + JSON.stringify(nm) + " [" + raw + "] a2=" + a[2] + " a3=" + a[3] + " " + sp + " phase=" + phase);
        } });
        log2("menu send hook on");
      } catch (e) { log2("menu send hook: " + e); }
    }
    const flagHunt = { cm: null, regs: null, bm: null, tmp: null, A: null, F: null, n: 0 };
    function flagInit() {
      const fh = flagHunt;
      fh.cm = new CModule(`
typedef unsigned long uint64_t; typedef int int32_t; typedef unsigned char uint8_t;
struct iov { void *b; unsigned long l; };
extern long process_vm_readv(int, const struct iov *, unsigned long, const struct iov *, unsigned long, unsigned long);
extern int getpid(void);
static int rd(uint64_t src, void *dst, unsigned long len) {
  struct iov l = { dst, len }, r = { (void *) src, len };
  return process_vm_readv(getpid(), &l, 1, &r, 1, 0) == (long) len;
}
void snap0(uint64_t base, uint64_t len, uint8_t *bm, uint64_t bit, int32_t *tmp) {
  uint64_t off, i;
  for (off = 0; off < len; off += 1048576) {
    uint64_t c = len - off < 1048576 ? len - off : 1048576;
    if (!rd(base + off, tmp, c)) continue;
    for (i = 0; i < c / 4; i++) if (tmp[i] == 0) { uint64_t b = bit + off / 4 + i; bm[b >> 3] |= 1 << (b & 7); }
  }
}
int pick1(uint64_t base, uint64_t len, uint8_t *bm, uint64_t bit, int32_t *tmp, uint64_t *A, int32_t *F, int n, int max) {
  uint64_t off, i;
  for (off = 0; off < len && n < max; off += 1048576) {
    uint64_t c = len - off < 1048576 ? len - off : 1048576;
    if (!rd(base + off, tmp, c)) continue;
    for (i = 0; i < c / 4 && n < max; i++) { uint64_t b = bit + off / 4 + i; if (tmp[i] == 1 && (bm[b >> 3] >> (b & 7) & 1)) { F[n] = 0; A[n++] = base + off + i * 4; } }
  }
  return n;
}
void fpoll(uint64_t *A, int32_t *F, int n, int tick) {
  int i; int32_t v;
  for (i = 0; i < n; i++) {
    if (F[i] == -1) continue;
    if (!rd(A[i], &v, 4)) { F[i] = -1; continue; }
    if (v == 0) { if (F[i] == 0) F[i] = tick; }
    else if (v == 1) { if (F[i] > 0) F[i] = -1; }
    else F[i] = -1;
  }
}
void hold(uint64_t *A, int n) { int i; for (i = 0; i < n; i++) { int32_t v; if (rd(A[i], &v, 4) && v == 0) *(volatile int32_t *) A[i] = 1; } }
`, { process_vm_readv: Process.getModuleByName("libc.so").getExportByName("process_vm_readv"), getpid: Process.getModuleByName("libc.so").getExportByName("getpid") });
      fh.tmp = Memory.alloc(1048576);
      fh.A = Memory.alloc(400000 * 8);
      fh.F = Memory.alloc(400000 * 4);
      const mine = (r) => [fh.tmp, fh.A, fh.F].some((p) => p.compare(r.base) >= 0 && p.compare(r.base.add(r.size)) < 0);
      fh.regs = [];
      let bits = 0;
      for (const r of Process.enumerateRanges("rw-")) {
        if (r.size < 65536 || r.size > 320 * 1048576 || mine(r) || r.file && r.file.path && /\.so$|dalvik|\.art|\.oat|\.vdex|kgsl|dmabuf|gralloc/.test(r.file.path)) continue;
        if (bits * 4 > 1400 * 1048576) break;
        fh.regs.push({ base: r.base, size: r.size, bit: bits });
        bits += Math.ceil(r.size / 4);
      }
      fh.bm = Memory.alloc(Math.ceil(bits / 8) + 8);
      fh.snap0 = new NativeFunction(fh.cm.snap0, "void", ["uint64", "uint64", "pointer", "uint64", "pointer"]);
      fh.pick1 = new NativeFunction(fh.cm.pick1, "int", ["uint64", "uint64", "pointer", "uint64", "pointer", "pointer", "pointer", "int", "int"]);
      fh.poll = new NativeFunction(fh.cm.fpoll, "void", ["pointer", "pointer", "int", "int"]);
      fh.hold = new NativeFunction(fh.cm.hold, "void", ["pointer", "int"]);
      globalThis.wzmFlagHunt = fh;
    }
    async function flagHuntRun() {
      if (globalThis.wzmFlagRan) return;
      globalThis.wzmFlagRan = true;
      const fh = flagHunt, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      try {
        const t0 = Date.now();
        flagInit();
        for (const r of fh.regs) fh.snap0(uint64(r.base.toString()), uint64(r.size), fh.bm, uint64(r.bit), fh.tmp);
        log2("flag hunt: zeros noted in " + fh.regs.length + " regions, " + (Date.now() - t0) + " ms");
        while (!globalThis.wzmPlayT || Date.now() - globalThis.wzmPlayT < 5000) await sleep(250);
        const t1 = Date.now();
        let n = 0;
        for (const r of fh.regs) n = fh.pick1(uint64(r.base.toString()), uint64(r.size), fh.bm, uint64(r.bit), fh.tmp, fh.A, fh.F, n, 400000);
        fh.n = n;
        log2("flag hunt: " + n + " flags went 0 to 1 by match start (" + (Date.now() - t1) + " ms)");
        for (let tick = 1; tick <= 50; tick++) { await sleep(500); fh.poll(fh.A, fh.F, n, tick); }
        const tp = globalThis.wzmPlayT, hits = [], hist = {};
        for (let i = 0; i < n; i++) {
          const f = fh.F.add(i * 4).readS32();
          if (f <= 0) continue;
          const sec = ((t1 - tp) / 1000 + f / 2) | 0;
          hist[sec] = (hist[sec] || 0) + 1;
          if (sec >= 10 && sec <= 19) hits.push({ a: fh.A.add(i * 8).readU64(), sec });
        }
        log2("flag hunt: flips by second after match start " + JSON.stringify(hist));
        log2("flag hunt: " + hits.length + " flipped at 10-19 s: " + hits.slice(0, 40).map((h) => h.a.toString(16) + "@" + h.sec).join(" "));
        if (!hits.length || hits.length > 8 || storage2 && storage2.read("wzm_grace_off")) return;
        const H = Memory.alloc(hits.length * 8);
        hits.forEach((h, i) => H.add(i * 8).writeU64(h.a));
        globalThis.wzmFlagHold = H;
        fh.hold(H, hits.length);
        log2("flag hold: " + hits.length + " flags set back to 1");
        status("Loadout swap stays open this match.");
        for (let k = 0; k < 1200 && globalThis.wzmPlayT === tp; k++) { await sleep(500); fh.hold(H, hits.length); }
      } catch (e) { log2("flag hunt: " + e); }
    }
    async function graceHunt() {
      if (globalThis.wzmGraceDone) return;
      globalThis.wzmGraceDone = true;
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      try {
        const regs = Process.enumerateRanges("rw-").filter((r) => r.size >= 65536 && r.size <= 320 * 1048576 && !(r.file && r.file.path && /\.so$|dalvik|\.art|\.oat|\.vdex|kgsl|dmabuf|gralloc/.test(r.file.path)));
        const cm = new CModule(`
int scan(unsigned long base, unsigned long len, unsigned long *A, signed char *V, int n, int max) {
  const int *p = (const int *) base; unsigned long cnt = len / 4, i;
  for (i = 0; i < cnt && n < max; i++) { int v = p[i]; if (v >= 4 && v <= 20) { A[n] = base + i * 4; V[n] = (signed char) v; n++; } }
  return n;
}
int filt(unsigned long *A, signed char *V, int n, int lo, int hi) {
  int m = 0, i;
  for (i = 0; i < n; i++) { int v = *(volatile int *) A[i]; int d = V[i] - v; if (d >= lo && d <= hi && v >= 0) { A[m] = A[i]; V[m] = (signed char) v; m++; } }
  return m;
}`);
        const scanF = new NativeFunction(cm.scan, "int", ["uint64", "uint64", "pointer", "pointer", "int", "int"]);
        const filtF = new NativeFunction(cm.filt, "int", ["pointer", "pointer", "int", "int", "int"]);
        const MAX = 6e6, Ab = Memory.alloc(MAX * 8), Vb = Memory.alloc(MAX);
        globalThis.wzmGraceMem = [cm, Ab, Vb];
        const mine = (r) => [Ab, Vb].some((p) => p.compare(r.base) >= 0 && p.compare(r.base.add(r.size)) < 0);
        let n = 0, total = 0;
        const t0 = Date.now();
        for (const r of regs) {
          if (total > 1400 * 1048576 || n >= MAX) break;
          if (mine(r)) continue;
          total += r.size;
          n = scanF(uint64(r.base.toString()), uint64(r.size), Ab, Vb, n, MAX);
        }
        log2("grace hunt: " + (total / 1048576 | 0) + " MB, " + n + " values in " + (Date.now() - t0) + " ms");
        await sleep(1200);
        n = filtF(Ab, Vb, n, 1, Math.ceil((Date.now() - t0) / 1000) + 1);
        log2("grace hunt: " + n + " went down");
        for (let k = 0; k < 3 && n > 20000; k++) { await sleep(1000); n = filtF(Ab, Vb, n, 0, 2); log2("grace hunt: " + n + " still falling"); }
        let cand = [];
        for (let i = 0; i < Math.min(n, 20000); i++) { const v = Vb.add(i).readS8(); cand.push({ a: Number(Ab.add(i * 8).readU64().toString()), v, h: [v] }); }
        for (let k = 0; k < 4; k++) {
          await sleep(1000);
          cand = cand.filter((c) => { let v; try { v = ptr("0x" + c.a.toString(16)).readS32(); } catch (e) { return false; } const d = c.v - v; if (d < 0 || d > 2 || v <= 0) return false; c.h.push(v); c.v = v; return true; });
        }
        cand = cand.filter((c) => { const d = c.h[0] - c.v; return d >= 3 && d <= 5; });
        log2("grace hunt: " + cand.length + " steady counters");
        const tp = globalThis.wzmPlayT || Date.now(), now = Date.now();
        const want = tp + 19300;
        cand = cand.filter((c) => Math.abs(now + c.v * 1000 - want) <= 1600);
        log2("grace hunt: " + cand.length + " match the grace timing " + cand.map((c) => "0x" + c.a.toString(16) + "=" + c.v).join(" ").slice(0, 400));
        if (storage2 && storage2.read("wzm_grace_off")) return;
        let rewrites = 0, told = false;
        for (let tick = 0; tick < 2400 && cand.length; tick++) {
          await sleep(500);
          const keep = [];
          for (const c of cand) {
            let v; try { v = ptr("0x" + c.a.toString(16)).readS32(); } catch (e) { continue; }
            if (v < 0 || v > 20) { log2("grace hold: drop 0x" + c.a.toString(16) + " v=" + v); continue; }
            if (v < c.v) c.last = tick;
            if (tick > 12 && tick - (c.last || 0) > 8 && v !== c.v) { continue; }
            c.v = v; keep.push(c);
          }
          cand = keep;
          if (tick === 8 && cand.length > 6) { log2("grace hold: " + cand.length + " candidates, too many, not touching"); return; }
          for (const c of cand) {
            if (c.v > 0 && c.v <= 3) {
              try { ptr("0x" + c.a.toString(16)).writeS32(10); c.v = 10; rewrites++; } catch (e) {}
              if (!told) { told = true; log2("grace hold: holding " + cand.map((x) => "0x" + x.a.toString(16)).join(" ")); status("Loadout swap stays open this match."); }
            }
          }
          if (tick % 60 === 59) log2("grace hold: " + cand.length + " held, " + rewrites + " rewrites, values " + cand.map((x) => x.v).join(","));
        }
      } catch (e) { log2("grace hunt: " + e); }
    }
    function setPhase(p, text2) {
      if (p === "PLAYING") globalThis.wzmPlayT = Date.now();

      if (p === "HOSTING") { globalThis.wzmSpawnT = 0; menuHook(); loadoutChecked = false; }
      if ((p === "PARTY" || p === "PLAYING") && !loadoutChecked) {
        loadoutChecked = true;
        setTimeout(() => checkActiveLoadout(), 6e3);
      }
      if (p === "PARTY") globalThis.wzmSpawnT = Date.now();
      if (p === "PLAYING") log2("match running (" + (globalThis.wzmSpawnT ? ((Date.now() - globalThis.wzmSpawnT) / 1e3).toFixed(1) + "s after spawn" : "?") + ")");
      phase = p;
      log2("phase " + p + (text2 ? ": " + text2 : ""));
      if (text2) status(text2);
    }
    function sink(stage) {
      return (payload) => {
        queue.push([stage, payload]);
        if (!draining) {
          draining = true;
          setImmediate(drain);
        }
      };
    }
    function drain() {
      draining = false;
      while (queue.length) {
        const [stage, p] = queue.shift();
        try {
          event(stage, p);
        } catch (_) {
        }
        try {
          handle(stage, p);
        } catch (e) {
          log2("handler " + stage + ": " + e);
        }
      }
    }
    function oneShot(name, source, isDone, timeoutMs, start, quiet = false) {
      return new Promise((resolve, reject) => {
        let stage = null, settled = false;
        const timer = setTimeout(() => settle(false, new Error(name + " timed out")), timeoutMs);
        function settle(ok, value) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          setImmediate(() => {
            if (stage !== null) stage.unload();
            ok ? resolve(value) : reject(value);
          });
        }
        try {
          stage = runStage(name, source, { onMessage(p) {
            if (!quiet) sink(name)(p);
            if (isDone(p)) settle(true, p);
          } });
          if (start) start(stage);
        } catch (e) {
          settle(false, e);
        }
      });
    }
    async function lua(name, source, timeoutMs = 15e3, quiet = false) {
      const r = await oneShot(
        "lua_" + name,
        LUA_EXEC,
        (p) => p && p.kind === "lua_result",
        timeoutMs,
        (st) => st.exports.run(source),
        quiet
      );
      const out = r.out || {};
      if (!quiet) log2("lua " + name + ": load=" + out.load + " pcall=" + out.pcall + " " + String(out.result ?? out.exception ?? "").slice(0, 160));
      return out;
    }
    // Generated Lua is ASCII only: non-ASCII is escaped as UTF-8 bytes so lengths stay right
    function luaStr(v) {
      const s = String(v), esc = (b) => "\\" + String(b).padStart(3, "0");
      let out = '"';
      for (let i = 0; i < s.length; i++) {
        let c = s.charCodeAt(i);
        if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
          const d = s.charCodeAt(i + 1);
          if (d >= 0xdc00 && d <= 0xdfff) {
            c = 0x10000 + (c - 0xd800 << 10) + (d - 0xdc00);
            i++;
          }
        }
        if (c >= 0xd800 && c <= 0xdfff) c = 0xfffd;
        if (c >= 0x20 && c < 0x7f) out += c === 34 || c === 92 ? esc(c) : String.fromCharCode(c);
        else if (c < 0x80) out += esc(c);
        else if (c < 0x800) out += esc(0xc0 | c >> 6) + esc(0x80 | c & 63);
        else if (c < 0x10000) out += esc(0xe0 | c >> 12) + esc(0x80 | c >> 6 & 63) + esc(0x80 | c & 63);
        else out += esc(0xf0 | c >> 18) + esc(0x80 | c >> 12 & 63) + esc(0x80 | c >> 6 & 63) + esc(0x80 | c & 63);
      }
      return out + '"';
    }
    // Validate the save line by line, skip bad lines instead of dropping the file
    function loadoutRows(tsv) {
      const rows = [], bad = [];
      for (const raw of String(tsv || "").split("\n")) {
        const l = raw.replace(/\r$/, "");
        if (!l || l.startsWith("#")) continue;
        const i = l.indexOf("\t"), j = i < 0 ? -1 : l.indexOf("\t", i + 1);
        const p = i < 0 ? l : l.slice(0, i), t = j < 0 ? "" : l.slice(i + 1, j);
        if (j < 0 || !/^\d+(\.(\d+|[A-Za-z_]\w*))*$/.test(p) || !/^[a-z]+$/.test(t)) {
          bad.push(p.slice(0, 48));
          continue;
        }
        rows.push([p, t, l.slice(j + 1)]);
      }
      return { rows, bad };
    }
    function hasSavedLoadouts() {
      if (!storage2) return false;
      return ["wzm_loadouts.tsv", "wzm_loadouts.tsv.bak"].some((f) => loadoutRows(storage2.read(f)).rows.length > 0);
    }
    function restoreLoadoutsLua(rows, file) {
      const num = /^-?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;
      const val = (t, v) => t === "number" && num.test(v) || t === "boolean" && /^(true|false)$/.test(v) ? v : luaStr(v);
      const items = rows.map(([p, t, v]) => "{" + luaStr(p) + "," + val(t, v) + "}").join(",\n");
      return `local V={
${items}
}
local PD=rawget(_G,'PLAYER_DATA');local core
for k,v in pairs(PD or {}) do if tostring(k):find('08b73907b55c4d71',1,true) then core=v end end
if type(core)~='function' then return 'no core' end
local ok_n,bad_n,groups=0,0,0
local kinds,order={},{}
local pool
local function plain(v) local t=type(v) return t=='number' or t=='string' or t=='boolean' end
local function fill(s,depth)
  if depth>8 then return end
  local a,v=pcall(function() return s:get() end)
  if a then if v~=nil and not plain(v) then pool[tostring(v)]=v end return end
  local ks,seen={},{}
  pcall(function() for k,_ in pairs(s) do if seen[k] then break end; seen[k]=true; if k~='__pad' then ks[#ks+1]=k end; if #ks>64 then break end end end)
  if #ks>0 then for _,k in ipairs(ks) do local b,c=pcall(function() return s[k] end); if b and c~=nil then fill(c,depth+1) end end
  else local b,n=pcall(function() return #s end)
    if b and type(n)=='number' and n>0 and n<=64 then for i=0,n-1 do local d,c=pcall(function() return s[i] end); if d and c~=nil then fill(c,depth+1) end end end
  end
end
local function trySet(root,n,v)
  local ok,err=pcall(function() n:set(v) end)
  if ok then return true end
  if type(v)=='string' then
    local h=v:gsub('^xhash: ','')
    if h~=v and pcall(function() n:set(h) end) then return true end
    local x=tonumber(h)
    if x and pcall(function() n:set(x) end) then return true end
    -- field rejects text: reuse a live value with the same name
    if not pool then pool={} for i=0,4 do local b,l=pcall(function() return root.loadouts[i] end); if b and l~=nil then fill(l,0) end end end
    local same=pool[v]
    if same~=nil and pcall(function() n:set(same) end) then return true end
  end
  return false,err
end
local function fail(path,v,err)
  bad_n=bad_n+1
  local key=path:gsub('^%d+','#'):gsub('%.%d+','.#')
  local k=kinds[key]
  if not k then
    k={n=0,ex=tostring(v):sub(1,40)..' ['..tostring(err or '?'):gsub('[\\r\\n]',' '):sub(1,80)..']'}
    kinds[key]=k;order[#order+1]=key
  end
  k.n=k.n+1
end
for _,gn in ipairs({'WZRankedLoadouts','RankedLoadouts','PrivateLoadouts','WZPrivateLoadouts'}) do
  local ok,root=pcall(core,0,CoD.StatsGroup[gn])
  if ok and root then
    groups=groups+1
    pool=nil
    for _,e in ipairs(V) do
      local n=root.loadouts
      local good,err=pcall(function()
        for part in string.gmatch(e[1],'[^%.]+') do local i=tonumber(part); n=n[i~=nil and i or part] end end)
      if good then good,err=trySet(root,n,e[2]) end
      if good then ok_n=ok_n+1 else fail(e[1],e[2],err) end
    end
    collectgarbage('collect')
  end
end
if groups==0 then return 'no loadout groups' end
local f={}
for i,key in ipairs(order) do if i>12 then break end local k=kinds[key] f[#f+1]=key..' x'..k.n..' = '..k.ex end
return 'restored '..ok_n..' fields ('..bad_n..' skipped) from ${file}'..(#f>0 and '; failed: '..table.concat(f,'; ') or '')
`;
    }
    const OP_GROUPS = "{'WZRankedLoadouts','RankedLoadouts','PrivateLoadouts','WZPrivateLoadouts'}";
    const OP_CORE = "local PD=rawget(_G,'PLAYER_DATA');local core\nfor k,v in pairs(PD or {}) do if tostring(k):find('08b73907b55c4d71',1,true) then core=v end end\n";
    const LUA_DUMP_OPERATOR = OP_CORE + `local out={}
for _,gn in ipairs(${OP_GROUPS}) do
  local ok,r=pcall(core,0,CoD.StatsGroup[gn])
  if ok and r then pcall(function()
    local cs=r.customizationSetup
    out[#out+1]=gn..'\\tsel\\t'..tostring(cs.selectedOperatorIndex:get())
    for i=0,1 do out[#out+1]=gn..'\\top'..i..'\\t'..tostring(cs.operators[i]:get()) end
    local done={}
    for i=0,1 do
      local op=tostring(cs.operators[i]:get())
      if not done[op] and op~='xhash: #x40' then done[op]=true
        local e=cs.operatorCustomization[(op:gsub('^xhash: ',''))]
        out[#out+1]=gn..'\\tcust\\t'..op..'\\t'..tostring(e.skin:get())..'\\t'..tostring(e.chroma:get())..'\\t'..
          tostring(e.execution:get())..'\\t'..tostring(e.taunt:get())..'\\t'..tostring(e.intro:get())
      end
    end
  end) end
end
return table.concat(out,'\\n')`;
    function restoreOperatorLua(tsv) {
      const safe = (v) => /^[\w:# .-]+$/.test(v);
      const rows = tsv.split("\n").map((l) => l.split("	")).filter((r) => /^[A-Za-z]+$/.test(r[0] || "") && r.slice(2).every(safe) && (r.length === 3 && /^(sel|op[01])$/.test(r[1]) || r.length === 8 && r[1] === "cust"));
      if (!rows.length) return null;
      const items = rows.map((r) => "{" + r.map((v) => `'${v}'`).join(",") + "}").join(",");
      return OP_CORE + `local V={${items}}
local function fk(t,h) if type(t)~='table' then return nil end for k,v in pairs(t) do if tostring(k)=='xhash: #x'..h then return v end end end
local opData=fk(OPERATOR,'072145c734039267f')
local okn,bad=0,0
for _,e in ipairs(V) do
  local good=pcall(function()
    local cs=core(0,CoD.StatsGroup[e[1]]).customizationSetup
    if e[2]=='sel' then cs.selectedOperatorIndex:set(tonumber(e[3])); return end
    if e[2]=='cust' then
      local c=cs.operatorCustomization[(e[3]:gsub('^xhash: ',''))]
      c.execution:set(tonumber(e[6])); c.taunt:set(tonumber(e[7])); c.intro:set(tonumber(e[8]))
      if e[4]~='xhash: #x40' and tostring(c.skin:get())~=e[4] then
        -- skin slots reject '#x' text: take the real skin value from the operator's own skin list
        local slot=cs.operators[1]; local keep=slot:get()
        slot:set((e[3]:gsub('^xhash: ',''))); local opX=slot:get(); slot:set(keep)
        local T=opData(opX); local list=fk(T,'0a44bec41ef81a271'); local skinX
        for _,it in pairs(list or {}) do local v=type(it)=='table' and fk(it,'03f1a2d18de6ad138'); if v and tostring(v)==e[4] then skinX=v end end
        if not skinX then error('skin not in list') end
        c.skin:set(skinX)
      end
      if tostring(c.skin:get())~=e[4] then error('skin mismatch') end
      return
    end
    -- the DDL setter parses '#x<hex>' into the xhash itself
    local h=e[3]:gsub('^xhash: ','')
    local n=cs.operators[tonumber(e[2]:sub(3))]
    n:set(h)
    if tostring(n:get())~=e[3] then error('mismatch') end
  end)
  if good then okn=okn+1 else bad=bad+1 end
end
return 'operator restored '..okn..' ('..bad..' skipped)'`;
    }
    let opRestored = false, opBaseline = null;
    async function restoreOperator() {
      const tsv = storage2 ? storage2.read("wzm_operator.tsv") : null;
      if (!tsv) {
        opRestored = true;
        return;
      }
      const src = restoreOperatorLua(tsv);
      if (!src) {
        opRestored = true;
        return;
      }
      const out = await lua("restore_operator", src, LUA_TIMEOUTS.restore);
      if (/\(0 skipped\)/.test(String(out.result || ""))) {
        opRestored = true;
        return;
      }
      try {
        opBaseline = (await lua("dump_operator", LUA_DUMP_OPERATOR, 2e4, true)).result;
      } catch (_) {
      }
    }
    async function saveOperator() {
      const out = await lua("dump_operator", LUA_DUMP_OPERATOR, 2e4, true);
      const res = out.result;
      if (typeof res !== "string" || out.pcall !== 0 || !res.includes("	op0	")) return;
      if (!opRestored) {
        if (opBaseline === null || res === opBaseline) return;
        opRestored = true;
      }
      const old = storage2.read("wzm_operator.tsv") || "";
      const key = (l) => l.split("	").slice(0, 3).join("	");
      const have = new Set(res.split("\n").filter((l) => l.split("	")[1] === "cust").map(key));
      const keep = old.split("\n").filter((l) => {
        const f = l.split("	");
        return f[1] === "cust" && f.length === 8 && !have.has(key(l));
      });
      const merged = keep.length ? res + "\n" + keep.join("\n") : res;
      if (old === merged) return;
      storage2.write("wzm_operator.tsv", merged);
      log2("saved operator: " + (res.split("\n").find((l) => l.includes("	op0	")) || ""));
    }
    let loadoutsRestored = false;
    var loadoutsRestoreOk = null, loadoutChecked = false, starterWritten = false;
    let gearOpened = false;
    async function restoreLoadouts() {
      // Once per game process. Running it again would overwrite edits made in Gear Up
      // since the last save with the older copy on disk.
      if (loadoutsRestored) return;
      loadoutsRestored = true;
      try {
        await restoreOperator();
      } catch (e) {
        log2("restore operator: " + e);
      }
      if (!hasSavedLoadouts()) {
        log2("no saved loadouts");
        loadoutsRestoreOk = null;
        await enableLoadoutSlots();
        return;
      }
      let ok = await restoreFrom("restore_loadouts", "wzm_loadouts.tsv");
      if (!ok) {
        log2("restore: main save unusable, trying wzm_loadouts.tsv.bak");
        ok = await restoreFrom("restore_loadouts_bak", "wzm_loadouts.tsv.bak");
      }
      if (!ok) log2("restore: no usable save");
      loadoutsRestoreOk = ok;
      await enableLoadoutSlots();
    }
    async function restoreFrom(name, file) {
      const { rows, bad } = loadoutRows(storage2.read(file));
      if (bad.length) log2("restore " + file + ": skipped " + bad.length + " bad lines " + JSON.stringify(bad.slice(0, 5)));
      if (!rows.length) return false;
      let out;
      try {
        out = await lua(name, restoreLoadoutsLua(rows, file), LUA_TIMEOUTS.restore);
      } catch (e) {
        log2("restore " + file + ": " + e);
        return false;
      }
      const res = String(out.result ?? out.exception ?? "");
      const at = res.indexOf("; failed: ");
      if (at >= 0) log2("restore failed fields: " + res.slice(at + 10, at + 1210));
      return out.load === 0 && out.pcall === 0 && /^restored [1-9]/.test(res);
    }
    // After spawn, read the five live loadouts (primary/secondary) to confirm the save applied
    async function checkActiveLoadout() {
      if (phase !== "PARTY" && phase !== "AI" && phase !== "PLAYING") return;
      try {
        const out = await lua("active_loadout", LUA_ACTIVE_LOADOUT, 1e4, true);
        const cls = req && Number.isInteger(req.classIndex) ? req.classIndex + 1 : 1;
        log2("loadout in match: class " + cls + " | " + String(out.result ?? out.exception ?? "").slice(0, 900));
      } catch (e) {
        log2("loadout in match: " + e);
      }
    }
    // Enable the five loadout slots after restore so the Gear Up picker can select them
    async function enableLoadoutSlots() {
      try {
        await lua("loadout_slots", LUA_LOADOUT_SLOTS, 1e4);
      } catch (e) {
        log2("loadout slots: " + e);
      }
    }
    async function saveLoadouts() {
      if (!storage2) return;
      try {
        await saveOperator();
      } catch (e) {
        log2("save operator: " + e);
      }
      const out = await lua("dump_loadouts", LUA_DUMP_LOADOUTS, 6e4);
      const res = out.result;
      if (typeof res !== "string" || out.pcall !== 0) return;
      if (res === "NOTHING_EDITED") return;
      const old = storage2.read("wzm_loadouts.tsv") || "";
      if (old.split("\n").slice(1).join("\n") === res.split("\n").slice(1).join("\n")) return;
      if (old) storage2.write("wzm_loadouts.tsv.bak", old);
      storage2.write("wzm_loadouts.tsv", res);
      log2("saved " + (res.split("\n").length - 1) + " loadout fields");
    }
    function weaponRegistry() {
      const b = Process.getModuleByName("libgame.so").base;
      const count = b.add(113973936).readU32();
      const table = b.add(113973952);
      const empty = [];
      for (let i = 0; i <= Math.min(count, 4096); i++)
        if (table.add(i * 8).readPointer().isNull()) empty.push(i);
      return { count, empty, countAddr: b.add(113973936) };
    }
    let fatalHook = null;
    function armFatalWitness() {
      if (fatalHook !== null) return;
      const b = Process.getModuleByName("libgame.so").base;
      fatalHook = attachAnywhere(b.add(19534580), function() {
        let msg = "?";
        try {
          msg = this.context.x3.readCString(600);
        } catch (_) {
        }
        log2("GAME FATAL ERROR: " + msg);
      });
    }
    function restoreWeaponRegistry() {
      if (catalogCountBefore === null) return;
      const r = weaponRegistry();
      log2("weapon registry before match: count=" + r.count + " empty=" + JSON.stringify(r.empty.slice(0, 20)) + " -> restoring count " + catalogCountBefore);
      r.countAddr.writeU32(catalogCountBefore);
      unlocked = false;
    }
    function ensureHost(o) {
      if (host !== null) return;
      const cls = o && Number.isInteger(o.classIndex) && o.classIndex >= 0 && o.classIndex < 10 ? o.classIndex : 0;
      const base = o && o.map === "mp_mgl_wz2_sierra" ? HOST_VERDANSK : HOST_PLAY;
      const FLOW_DECL = "let pending=null,flowOverride=false;";
      const src = base.split("__WZM_CLASS_INDEX__").join(String(cls)).split(FLOW_DECL).join(FLOW_DECL + "globalThis.wzmSetFlow=v=>{flowOverride=!!v;FASTMEM.writeS32(v?1:0);return flowOverride;};").split("if(UI_RETRY&&!UI_WAIT_ASSET)setTimeout(").join("if(UI_RETRY&&!UI_WAIT_ASSET&&!globalThis.wzmFrontend)setTimeout(").split("  if(conn!==8)return;").join("  if(conn!==8||globalThis.wzmFrontend)return;").split("if(BOTS&&!humanInWorld){humanInWorld=true;").join("if(BOTS&&!humanInWorld&&!globalThis.wzmFrontend){humanInWorld=true;").split("if(pending){const j=pending;pending=null;").join('if(pending){const j=pending;pending=null;if(globalThis.wzmFromRoom&&!globalThis.wzmRoomStopped){try{const wc=at(0xbeb07f4);globalThis.wzmWorldCount=wc.readS32();wc.writeS32(0);prep1(0);prep2();prep3();worldUnload(1);globalThis.wzmRoomStopped=true;send({s:"roomStopped",worlds:globalThis.wzmWorldCount});}catch(e){send({s:"roomStopErr",e:""+e});}}').split("prep1(0);prep2();prep3();worldUnload(1);send({s:").join("if(!globalThis.wzmRoomStopped){prep1(0);prep2();prep3();worldUnload(1);}send({s:").split("hostStart();send({s:'hostStartReturned'});").join("hostStart();send({s:'hostStartReturned',worlds:at(0xbeb07f4).readS32()});");
      host = runStage(
        "host_spawn",
        src,
        { onMessage: sink("host"), globals: { WZM_GFX_ENV: { off: true } } }
      );
      hostClass = cls;
      log2("host loaded (class " + (cls + 1) + ")");
      globalThis.wzmHost = host;
    }
    async function prepareMenu(defaults) {
      if (phase !== "IDLE") return;
      setPhase("PREPARING", "Preparing offline profile\u2026");
      try {
        if (!profileReady) {
          const fp = await oneShot(
            "fake_player",
            FAKE_PLAYER_JS,
            (p) => p && typeof p === "object" && "bound" in p,
            1e4
          );
          log2("fake player data: " + JSON.stringify(fp));
          await lua("fake_player_data", FAKE_PLAYER_LUA, 1e4);
          profileReady = true;
        }
        await restoreLoadouts();
        let pending = null;
        try {
          pending = JSON.parse(storage2 && storage2.read("wzm_pending_match.json") || "null");
        } catch (_) {
        }
        if (pending) storage2.write("wzm_pending_match.json", "{}");
        // The user starts every match by hand now; never join one on launch.
        if (false) {
          setPhase("MENU", "Game restarted. Starting your match now \u2014 do not tap anything\u2026");
          setTimeout(() => play({ ...pending.req, fromRestart: true }).then(status), 1500);
          startKeeper();
          return;
        }
        ensureHost(defaults);
        if (storage2 && storage2.read("wzm_test_no_auto_unlock")) {
          setPhase("MENU", "Ready (auto-unlock off for this test).");
        } else {
          setPhase("MENU", "Ready. Unlocking everything\u2026");
          await unlockAll({ open: false, catalog: false });
          await installGearWatch();
        }
        startKeeper();
      } catch (e) {
        setPhase("FAILED", "Offline setup failed: " + (e && e.message || e));
      }
    }
    async function unlockAll({ open = false, catalog = true } = {}) {
      if (busy) return "Busy: " + busy;
      if (phase !== "MENU") return "Unlocks work in the main menu only";
      busy = "unlock";
      try {
        status("Unlocking guns, operators, skins and camos\u2026");
        if (previewGuard === null) {
          previewGuard = runStage("frontend_preview_guard", PREVIEW_GUARD, { onMessage: sink("preview_guard") });
        }
        if (frontendStarted) catalog = false;
        if (catalog && !catalogRegistered && unlocked) {
          catalogCountBefore = weaponRegistry().count;
          const cat = await oneShot("weapon_catalog", WEAPON_CATALOG, (p) => p && p.kind === "done", 45e3);
          log2("weapon catalog: " + JSON.stringify(cat).slice(0, 200));
          catalogRegistered = true;
        }
        if (!unlocked) {
          if (catalog && catalogCountBefore === null) catalogCountBefore = weaponRegistry().count;
          const skip = storage2 && storage2.read("wzm_test_skip") || "";
          if (catalog && !catalogRegistered && !skip.includes("catalog")) {
            const cat = await oneShot(
              "weapon_catalog",
              WEAPON_CATALOG,
              (p) => p && p.kind === "done",
              45e3
            );
            log2("weapon catalog: " + JSON.stringify(cat).slice(0, 200));
            catalogRegistered = true;
          } else log2("TEST: weapon catalog skipped");
          if (!profileReady) {
            const fp = await oneShot(
              "fake_player",
              FAKE_PLAYER_JS,
              (p) => p && typeof p === "object" && "bound" in p,
              1e4
            );
            log2("fake player data: " + JSON.stringify(fp));
            await lua("fake_player_data", FAKE_PLAYER_LUA, 1e4);
            profileReady = true;
          }
          const hub = await oneShot(
            "hub_restore",
            HUB_RESTORE,
            (p) => p && p.kind === "lua_result",
            15e3,
            (st) => st.exports.run("go")
          );
          log2("hub: " + JSON.stringify(hub.out || hub).slice(0, 200));
          await lua("offline_unlocks", LUA_OFFLINE_UNLOCKS, 1e4);
        }
        await lua("client_fence", LUA_CLIENT_FENCE, LUA_TIMEOUTS.fence);
        if (!seeded) {
          seeded = true;
          // Default loadouts are written only when there is no save
          if (!hasSavedLoadouts()) {
            await lua("seed_loadouts", LUA_SEED_LOADOUTS, LUA_TIMEOUTS.seed);
            starterWritten = true;
            loadoutsRestored = false;
          } else log2("starter loadouts skipped: saved loadouts found");
        }
        await restoreLoadouts();
        if (loadoutsRestoreOk === false && !starterWritten) {
          log2("saved loadouts unusable, writing starter loadouts");
          await lua("seed_loadouts", LUA_SEED_LOADOUTS, LUA_TIMEOUTS.seed);
          starterWritten = true;
        }
        const ext = await lua("unlocks_ext", LUA_UNLOCKS_EXT, LUA_TIMEOUTS.ext);
        await lua("unlocks_level", LUA_UNLOCKS_LEVEL, LUA_TIMEOUTS.level);
        if (open) {
          await lua("open_gear_up", LUA_OPEN_GEAR_UP, LUA_TIMEOUTS.open);
          gearOpened = true;
        }
        unlocked = true;
        const msg = "Everything unlocked. " + (open ? "Gear Up opened." : (catalogRegistered || matchCount > 0) && !chainOn() ? "Ready. Close the game and reopen it before the next match." : "Ready. PLAY starts instantly.");
        status(msg);
        log2("unlocks_ext: " + String(ext.result || "").slice(0, 200));
        return msg;
      } catch (e) {
        const msg = "Unlock failed: " + (e && e.message || e);
        status(msg);
        return msg;
      } finally {
        busy = null;
      }
    }
    let feHooks = [];
    let svHold = null;
    function holdRoomServer() {
      if (svHold !== null) return;
      try {
        const B = Process.getModuleByName("libgame.so").base;
        const frame = B.add(63901920);
        svHold = { on: true, skipped: 0 };
        const orig = new NativeFunction(frame, "pointer", ["pointer", "pointer", "pointer", "pointer"]);
        const cb = new NativeCallback((a, b, c, d) => {
          if (svHold.on) {
            svHold.skipped++;
            return ptr(0);
          }
          return orig(a, b, c, d);
        }, "pointer", ["pointer", "pointer", "pointer", "pointer"]);
        svHold.cb = cb;
        Interceptor.replace(frame, cb);
        svHold.hs = Interceptor.attach(B.add(23206576), { onLeave() {
          if (!svHold.on) return;
          svHold.on = false;
          log2("room server hold released after " + svHold.skipped + " skipped frames");
          setTimeout(() => {
            try {
              Interceptor.revert(frame);
              svHold.hs.detach();
            } catch (e) {
              log2("hold revert: " + e);
            }
          }, 2e3);
        } });
        log2("room server held for the match switch");
      } catch (e) {
        log2("room hold: " + e);
        svHold = null;
      }
    }
    function startFrontendRoom() {
      if (feHooks.length || host === null || storage2 && storage2.read("wzm_no_frontend_room")) return;
      try {
        const B = Process.getModuleByName("libgame.so").base;
        const r1 = B.add(61530784), r2 = B.add(61530800);
        feHooks.push(Interceptor.attach(B.add(57336476), {
          onEnter() {
            this.fe = this.returnAddress.equals(r1) || this.returnAddress.equals(r2);
          },
          onLeave(r) {
            if (this.fe && !frontendStarted && (r.toInt32() & 1) === 0) r.replace(ptr(1));
          }
        }));
        feHooks.push(Interceptor.attach(B.add(63740172), { onEnter() {
          if (frontendStarted || host === null) return;
          frontendStarted = true;
          try {
            host.global.wzmFrontend = true;
            host.global.wzmSetFlow(true);
          } catch (e) {
            log2("frontend flow: " + e);
          }
          gw.quietUntil = Date.now() + 3e4;
          gw.armed = false;
          gw.last = null;
          gw.idle = 0;
          globalThis.wzmRoomAt = Date.now();
          log2("menu 3D room starting");
        } }));
        log2("menu 3D room armed");
      } catch (e) {
        log2("frontend room: " + e);
      }
    }
    const gw = { last: null, idle: 0, armed: false, noisy: 0, disabled: false, timer: null, quietUntil: 0 };
    async function installGearWatch() {
      if (catalogRegistered || gw.disabled) return;
      try {
        const r = await lua("gear_watch", LUA_GEAR_WATCH, 1e4);
        gw.last = null;
        gw.idle = 0;
        gw.armed = false;
        gw.noisy = 0;
        if (gw.timer === null) gw.timer = setInterval(gearPoll, 700);
        if (!String(r.result || "").startsWith("gear watch")) gw.disabled = true;
      } catch (e) {
        log2("gear watch: " + e);
      }
    }
    async function gearPoll() {
      if (phase !== "MENU" || busy || catalogRegistered || gw.disabled) return;
      if (Date.now() < gw.quietUntil) {
        gw.last = null;
        gw.idle = 0;
        gw.armed = false;
        return;
      }
      busy = "gearwatch";
      try {
        const n = parseInt((await lua("gear_poll", LUA_GEAR_POLL, 5e3, true)).result, 10);
        if (!Number.isFinite(n) || n < 0) {
          busy = null;
          gw.quietUntil = Date.now() + 25e3;
          await installGearWatch();
          return;
        }
        if (gw.last === null) {
          gw.last = n;
          return;
        }
        const d = n - gw.last;
        gw.last = n;
        if (d === 0) {
          if (++gw.idle >= 3) gw.armed = true;
          return;
        }
        if (!gw.armed) {
          if (++gw.noisy >= 6) {
            gw.disabled = true;
            log2("WEAPON_DEF is polled continuously; registering the weapon catalog now");
            busy = null;
            await unlockAll({ open: false, catalog: true });
          }
          return;
        }
        gw.armed = false;
        gw.idle = 0;
        if (gearOpened && unlocked) {
          // Already set up. Picking a weapon or skin also asks WEAPON_DEF; redoing the
          // unlock pass here reopened Gear Up and reverted the user's change.
          busy = null;
          setTimeout(async () => {
            if (busy || phase !== "MENU") return;
            busy = "save";
            try {
              await saveLoadouts();
            } catch (e) {
              log2("save after edit: " + e);
            } finally {
              if (busy === "save") busy = null;
            }
          }, 4e3);
          return;
        }
        log2("GEAR UP tap detected (WEAPON_DEF asked " + d + "x)");
        busy = null;
        if (chainOn() && hostUsedForMatch && host !== null && !(storage2 && storage2.read("wzm_no_frontend_room"))) {
          log2("chain: fresh host for the 3D room after a match");
          try {
            host.unload({ keepScope: true });
          } catch (e) {
            log2("chain unload: " + e);
          }
          retired.push(host);
          host = null;
          if (snapTimer !== null) {
            clearInterval(snapTimer);
            snapTimer = null;
          }
          ensureHost(req);
          hostUsedForMatch = false;
          frontendStarted = false;
          playButtonFixed = false;
        }
        if (!frontendStarted && !hostUsedForMatch && host !== null && !(storage2 && storage2.read("wzm_no_frontend_room"))) {
          status("Loading 3D Gear Up (about 1 minute; Gear Up opens by itself)\u2026");
          gearAfterRoom = true;
          startFrontendRoom();
          setTimeout(async () => {
            if (!gearAfterRoom) return;
            gearAfterRoom = false;
            log2("3D room did not finish; opening Gear Up without it");
            try {
              await unlockAll({ open: true, catalog: true });
            } catch (e) {
              log2("gear fallback: " + e);
            }
          }, 15e4);
          return;
        }
        status("Opening Gear Up\u2026");
        await unlockAll({ open: true, catalog: true });
      } catch (e) {
        log2("gear poll: " + e);
      } finally {
        if (busy === "gearwatch") busy = null;
      }
    }
    function startKeeper() {
      if (keeperTimer !== null) return;
      keeperTimer = setInterval(async () => {
        if (phase !== "MENU" || busy) return;
        busy = "keeper";
        try {
          const r = await lua("check_unlock_state", LUA_CHECK_UNLOCK, 1e4);
          if (String(r.result || "").includes("unlock=false")) {
            log2("UI was reset: restoring main menu and unlocks");
            loadoutsRestored = false;
            gearOpened = false;
            gw.quietUntil = Date.now() + 15e3;
            gw.armed = false;
            gw.last = null;
            gw.idle = 0;
            await lua("skip_online_fences", LUA_SKIP_REARM_HEAD + LUA_SKIP_ONLINE_FENCES, 1e4);
            playButtonFixed = false;
            busy = null;
            await new Promise((r2) => setTimeout(r2, 4e3));
            unlocked = false;
            await unlockAll({ open: false, catalog: catalogRegistered || matchCount > 0 });
            await installGearWatch();
          }
          if (frontendStarted && !playButtonFixed) {
            const pb = await lua("skip_play_button", LUA_SKIP_ONLINE_FENCES, 1e4, true);
            if (String(pb.result || "").includes("play button ready")) {
              playButtonFixed = true;
              log2("play button fixed");
              if (gearAfterRoom) {
                gearAfterRoom = false;
                busy = null;
                await unlockAll({ open: true, catalog: true });
              }
            }
          }
          keeperTicks++;
          if (keeperTicks % 3 === 0) await saveLoadouts();
        } catch (e) {
          log2("keeper: " + e);
        } finally {
          if (busy === "keeper") busy = null;
        }
      }, 1e4);
    }
    function stopKeeper() {
      if (keeperTimer !== null) {
        clearInterval(keeperTimer);
        keeperTimer = null;
      }
    }
    async function play(o) {
      if (phase === "PREPARING") return "Still preparing the menu, try again in a moment";
      if (phase !== "MENU") return "A match is already running (" + phase + ")";
      for (let i = 0; i < 40 && busy; i++) await new Promise((r) => setTimeout(r, 250));
      if (busy) return "Busy: " + busy;
      const wantClass = Number.isInteger(o.classIndex) ? o.classIndex : 0;
      log2("play: catalogRegistered=" + catalogRegistered + " host=" + (host !== null) + " class " + wantClass + "/" + hostClass + " matches=" + matchCount + " chain=" + chainOn() + " room=" + frontendStarted + " used=" + hostUsedForMatch);
      if ((catalogRegistered || matchCount > 0 || frontendStarted && !ROOM_INPLACE) && relaunch && (!chainOn() || roomBlocksChain())) {
        busy = "play";
        stopKeeper();
        status("Saving loadouts before exit\u2026");
        try {
          await lua("random_restore", RANDOM_RESTORE_LUA, 1e4);
        } catch (_) {
        }
        try {
          await saveLoadouts();
        } catch (e) {
          log2("save before restart: " + e);
        }
        setPhase("RESTARTING", "Loadouts saved. The game will close; open it again and tap Play.");
        setTimeout(exitGame, 1500);
        return "Loadouts saved. The game will close; open it again and tap Play.";
      }
      busy = "play";
      req = o;
      stopKeeper();
      try {
        setPhase("HOSTING", "Saving loadouts\u2026");
        try {
          await lua("random_restore", RANDOM_RESTORE_LUA, 1e4);
        } catch (_) {
        }
        if (!o.fromRestart) {
          try {
            await saveLoadouts();
          } catch (e) {
            log2("save before match: " + e);
          }
        }
        const fromRoom = frontendStarted && !hostUsedForMatch;
        if (!fromRoom) {
          await lua("client_fence_restore", LUA_CLIENT_FENCE_RESTORE, 1e4);
          if (storage2 && storage2.read("wzm_unlocks_off_before_match")) await lua("unlocks_off", LUA_UNLOCKS_OFF, 1e4);
          else {
            try {
              await lua("offline_unlocks", LUA_OFFLINE_UNLOCKS, 1e4);
              await lua("unlocks_ext", LUA_UNLOCKS_EXT, LUA_TIMEOUTS.ext);
              await lua("unlocks_level", LUA_UNLOCKS_LEVEL, LUA_TIMEOUTS.level);
            } catch (e) {
              log2("keep unlocks for match: " + e);
            }
          }
        }
        restoreWeaponRegistry();
        try {
          armFatalWitness();
        } catch (e) {
          log2("fatal witness: " + e);
        }
        if (!fromRoom) {
          try {
            await restoreLoadouts();
          } catch (e) {
            log2("restore before match: " + e);
          }
        }
        if (o.randomLoadout) {
          try {
            await lua("random_loadout", randomLoadoutLua(Number.isInteger(o.classIndex) ? o.classIndex : 0, Number.isInteger(o.seed) ? o.seed : Date.now() % 2147483647), 1e4);
          } catch (e) {
            log2("random loadout: " + e);
          }
        }
        if (menuWatch !== null) {
          menuWatch.unload();
          menuWatch = null;
        }
        for (const st of [party, creator, guard]) if (st !== null) retired.push(st);
        party = creator = guard = null;
        inWorld = false;
        wasInWorld = false;
        aiRetries = 0;
        lastSnap = null;
        const cls = Number.isInteger(o.classIndex) && o.classIndex >= 0 && o.classIndex < 10 ? o.classIndex : 0;
        if (host !== null && hostUsedForMatch) {
          log2("fresh host for match " + (matchCount + 1));
          // The last match's party, bot and guard stages still hold hooks on the
          // client channel and the spawn path; drop them before the next match.
          let dropped = 0;
          for (const st of retired.splice(0)) {
            if (st === host) continue;
            try {
              st.unload({ keepScope: true });
              dropped++;
            } catch (e) {
              log2("chain: stage unload: " + e);
            }
          }
          log2("chain: unloaded " + dropped + " stages from the last match");
          const sites = [0x337c1c0, 0x3a564bc, 0x3a5666c, 0x3cd7b58, 0x1384ee4, 0x138456c, 0x13d1c28, 0x33790e8, 0x3364384, 0x33837bc, 0x1621ab0];
          const dump = (tag) => {
            try {
              const b0 = Process.getModuleByName("libgame.so").base;
              log2("chain bytes " + tag + ": " + sites.map((x) => x.toString(16) + "=" + Array.from(new Uint8Array(b0.add(x).readByteArray(8))).map((v) => (v < 16 ? "0" : "") + v.toString(16)).join("")).join(" "));
            } catch (e) {
              log2("chain bytes: " + e);
            }
          };
          dump("before");
          try {
            const gb = Process.getModuleByName("libgame.so"), lo = gb.base, hi = gb.base.add(gb.size);
            const fmt = (p) => { try { return p.compare(lo) >= 0 && p.compare(hi) < 0 ? "g+" + p.sub(lo).toString(16) : DebugSymbol.fromAddress(p).toString().slice(0, 40); } catch (e) { return p.toString(); } };
            const rd = (p) => { try { return File.readAllText(p).trim(); } catch (e) { return "x"; } };
            const sample = (k) => {
              const tid = globalThis.wzmMainTid;
              if (k > 30 || !tid) return;
              try {
                const T = "/proc/self/task/" + tid + "/";
                const stt = rd(T + "stat"), sys = rd(T + "syscall");
                const st = stt === "x" ? "gone" : stt.split(") ")[1].slice(0, 1);
                let fr = [], pcs = "";
                const parts = sys.split(" ");
                if (parts.length >= 9) {
                  const sp = ptr(parts[parts.length - 2]), pc = ptr(parts[parts.length - 1]);
                  pcs = "nr=" + parts[0] + " pc=" + fmt(pc);
                  for (let i = 0; i < 0x1400 && fr.length < 20; i++) {
                    let v; try { v = sp.add(i * 8).readPointer().and(ptr("0xffffffffffff")); } catch (e) { break; }
                    if (v.compare(lo) > 0 && v.compare(hi) < 0) { const o = v.sub(lo).toString(16); if (fr.indexOf(o) < 0) fr.push(o); }
                  }
                } else pcs = "sys=" + sys.slice(0, 20);
                log2("stall stack " + k + " tid=" + tid + " st=" + st + " wchan=" + rd(T + "wchan") + " " + pcs + " | g+" + fr.join(" "));
                if (st === "gone") return;
              } catch (e) { log2("stall stack: " + e); }
              setTimeout(() => sample(k + 1), 1e3);
            };
            if (!globalThis.wzmExitHooks) {
              globalThis.wzmExitHooks = true;
              for (const n of ["exit", "_exit", "abort", "raise", "kill", "tgkill"]) {
                const p = Module.findExportByName("libc.so", n);
                if (p) Interceptor.attach(p, { onEnter(args) { if (!globalThis.wzmChainLive) return; let bt = ""; try { bt = Thread.backtrace(this.context, Backtracer.FUZZY).slice(0, 10).map(fmt).join(" "); } catch (e) {} log2("exitcall " + n + "(" + args[0] + "," + args[1] + ") th=" + Process.getCurrentThreadId() + " " + bt); } });
              }
            }
            globalThis.wzmChainLive = true;
            if (!globalThis.wzmTidHook) {
              globalThis.wzmTidHook = Interceptor.attach(lo.add(0x138456c), { onEnter() { globalThis.wzmMainTid = Process.getCurrentThreadId(); if (globalThis.wzmChainLive && !globalThis.wzmSampled) { globalThis.wzmSampled = true; setTimeout(() => sample(0), 800); } } });
            }
            globalThis.wzmSampled = false;
          } catch (e) { log2("stall stack setup: " + e); }
          setTimeout(() => dump("after+5s"), 5e3);
          setTimeout(() => dump("after+40s"), 4e4);
          host.unload({ keepScope: true });
          dump("unloaded");
          retired.push(host);
          host = null;
          if (snapTimer !== null) {
            clearInterval(snapTimer);
            snapTimer = null;
          }
        }
        if (host !== null && frontendStarted) {
          try {
            host.global.wzmFrontend = false;
            host.global.wzmFromRoom = true;
          } catch (e) {
            log2("frontend flag: " + e);
          }
        }
        try {
          beforeMatch(o);
        } catch (e) {
          log2("beforeMatch: " + e);
        }
        if (host === null) ensureHost(o);
        try {
          host.global.luiSendReset(cls);
        } catch (e) {
          log2("lui reset: " + e);
        }
        matchCount++;
        hostUsedForMatch = true;
        armChainWatch(fromRoom);
        const r = host.exports.go(o.map, o.gametype, o.enemies);
        log2("go(" + o.map + "," + o.gametype + "," + o.enemies + ") class " + (cls + 1) + " -> " + r);
        status("Loading " + o.mapLabel + " (" + o.modeLabel + ")\u2026");
        snapTimer = setInterval(pollSnap, 500);
        return "Starting " + o.mapLabel + "\u2026";
      } catch (e) {
        setPhase("FAILED", "Start failed: " + (e && e.message || e));
        return "Start failed";
      } finally {
        busy = null;
      }
    }
    function armChainWatch(fromRoom) {
      if (chainWatch !== null) clearTimeout(chainWatch);
      chainWatch = null;
      const chained = matchCount > 1 || fromRoom;
      if (!chained) return;
      log2("chain: match " + matchCount + (fromRoom ? " from 3D room" : " after a match") + ", in-process");
      if (storage2) storage2.write("wzm_chain_pending3", "1");
      chainWatch = setTimeout(async () => {
        chainWatch = null;
        if (inWorld || phase !== "HOSTING") return;
        if (storage2) storage2.write("wzm_chain_pending3", "0");
        const f = parseInt(storage2 && storage2.read("wzm_chain_fail3") || "0", 10) + 1;
        if (storage2) storage2.write("wzm_chain_fail3", String(f));
        log2("chain: match did not load in 150 s (fail " + f + "), saving and closing");
        try {
          if (typeof uploadLogs === "function") setTimeout(() => uploadLogs("chain", "", true, true), 500);
        } catch (_) {
        }
        try {
          await saveLoadouts();
        } catch (_) {
        }
        setPhase("RESTARTING", "Match did not load. The game will close; open it again and tap Play.");
        setTimeout(exitGame, 4e3);
      }, 15e4);
    }
    function pollSnap() {
      if (host === null) return;
      try {
        const snap = host.exports.snap();
        if (Number.isInteger(snap.clc0)) {
          if (snap.clc0 >= 7) wasInWorld = true;
          else if (wasInWorld && snap.clc0 < 5 && ["HOSTING", "PARTY", "AI", "PLAYING"].includes(phase)) {
            wasInWorld = false;
            setImmediate(onMatchLeft);
          }
        }
        const key = JSON.stringify(snap);
        if (key !== lastSnap) {
          lastSnap = key;
          sink("host")({ s: "state", ...snap });
        }
      } catch (e) {
        log2("snap: " + e);
      }
    }
    async function onMatchLeft() {
      log2("match left (client state dropped below 5)");
      if (snapTimer !== null) {
        clearInterval(snapTimer);
        snapTimer = null;
      }
      for (const st of [party, creator, guard]) if (st !== null) retired.push(st);
      party = creator = guard = null;
      setPhase("RETURNING", "Returning to the main menu\u2026");
      lua("random_restore", RANDOM_RESTORE_LUA, 1e4).catch(() => {
      });
      try {
        menuWatch = runStage("menu_return_watch", WATCH_JS, { onMessage: sink("menu_watch") });
        menuWatch.exports.start(LUA_SKIP_ONLINE_FENCES);
      } catch (e) {
        log2("menu watch: " + e);
      }
      await new Promise((r) => setTimeout(r, 12e3));
      setPhase("MENU", "Back in the main menu. Restoring unlocks\u2026");
      unlocked = false;
      if (chainOn() && !catalogRegistered) {
        // Leave the catalog unregistered so the Gear Up tap can rebuild the 3D room.
        gearOpened = false;
        await unlockAll({ open: false, catalog: false });
        gw.disabled = false;
        gw.quietUntil = Date.now() + 8e3;
        await installGearWatch();
      } else await unlockAll({ open: false, catalog: true });
      startKeeper();
    }
    function startParty() {
      setPhase("PARTY", "You spawned. Adding bots\u2026");
      party = runStage(
        "party_bot_inject",
        PARTY_ENV + PARTY_INJECT + "\nglobalThis.wzmBotArm();",
        { onMessage: sink("party") }
      );
    }
    function startBothSides() {
      if (req.enemies + req.friends === 0) {
        setPhase("PLAYING", "Match running with no AI.");
        return;
      }
      setPhase("AI", "Creating " + (req.enemies + req.friends) + " AI soldiers\u2026");
      const prefix = "globalThis.WZM_BOTH_SIDES_AI=" + JSON.stringify({ count: req.enemies + req.friends }) + ";\n";
      creator = runStage(
        "native_ai_both_sides",
        prefix + BOTH_SIDES_AI + "\nglobalThis.wzmBotArm();\n",
        { onMessage: sink("both_sides") }
      );
      setTimeout(() => {
        if (phase === "AI") {
          if (creator !== null) {
            retired.push(creator);
            creator = null;
          }
          setPhase("PLAYING", "Bots did not report back in time; the match keeps running.");
        }
      }, 15e4);
    }
    function startGuard() {
      if (creator !== null) {
        creator.unload();
        creator = null;
      }
      guard = runStage(
        "native_ai_veteran_guard",
        "globalThis.WZM_BOT_DIFF=" + req.difficulty + ";\n" + VETERAN_GUARD + "\nglobalThis.wzmBotArm();\n",
        { onMessage: sink("guard") }
      );
      setPhase("PLAYING", "Match running: " + req.enemies + " enemy, " + req.friends + " friendly, " + DIFFICULTIES[req.difficulty] + " AI.");
    }
    // One-time probe for the next fix (instant class change): find where the match
    // scripts sit in memory and log their header bytes. Runs once per process.
    let gscProbed = false;
    async function probeGsc() {
      if (gscProbed || phase !== "PLAYING") return;
      gscProbed = true;
      const hits = [], keys = [];

      const hex = (p, n) => {
        try {
          return Array.from(new Uint8Array(p.readByteArray(n))).map((b) => (b < 16 ? "0" : "") + b.toString(16)).join("");
        } catch (_) {
          return "?";
        }
      };
      const t0 = Date.now();
      let scanned = 0;
      for (const r of Process.enumerateRanges("r--")) {
        if (r.size > 64 * 1048576 || r.file && r.file.path && !/\.(ff|fd|xpak)|ashmem|anon/i.test(r.file.path)) continue;
        if (Date.now() - t0 > 25e3) break;
        scanned += r.size;
        try {
          for (const m of Memory.scanSync(r.base, r.size, "47 53 43 0d 0a")) {
            if (hits.length < 40) hits.push(m.address.sub(1) + " " + hex(m.address.sub(1), 48));
          }
          for (const m of Memory.scanSync(r.base, r.size, "63 6c 61 73 73 5f 73 65 6c 65 63 74")) {
            if (keys.length < 20) keys.push("cs " + m.address + " " + hex(m.address.sub(32), 96));
          }
          for (const m of Memory.scanSync(r.base, r.size, "43 48 41 4e 47 45 5f 43 4c 41 53 53")) {
            if (keys.length < 20) keys.push(m.address + " " + JSON.stringify((m.address.sub(24).readUtf8String(80) || "").replace(/[^\x20-\x7e]/g, ".")));
          }
        } catch (_) {
        }
        await new Promise((r2) => setTimeout(r2, 5));
      }
      log2("gsc probe: " + (scanned / 1048576 | 0) + " MB in " + (Date.now() - t0) + " ms, " + hits.length + " script headers, " + keys.length + " class keys");
      for (const h of hits) log2("gsc hdr " + h);
      for (const k of keys) log2("gsc key " + k);
    }
    function handle(stage, p) {
      if (!p || typeof p !== "object") return;
      const s = p.s || p.k || p.kind;
      if (stage === "host") {
        if (s === "clientEnterWorld" && !inWorld) {
          inWorld = true;
          if (chainWatch !== null) {
            clearTimeout(chainWatch);
            chainWatch = null;
            if (storage2) {
              storage2.write("wzm_chain_fail3", "0");
              storage2.write("wzm_chain_pending3", "0");
            }
            log2("chain: match loaded in-process");
          }
          if (phase === "HOSTING") status("Map loaded. Spawning with class " + ((req.classIndex || 0) + 1) + "\u2026");
        }
        if (s === "matchProbe" && phase === "HOSTING" && String(p.text || "").includes("spec=false"))
          startParty();
        if (s === "FAULT") log2("host FAULT " + JSON.stringify(p).slice(0, 300));
        return;
      }
      if (stage === "party") {
        if (s === "botInjectError" && phase === "PARTY")
          setPhase("PLAYING", "Bot injection failed; the match keeps running without bots.");
        else if (s === "botInjectFinal" && phase === "PARTY") startBothSides();
        return;
      }
      if (stage === "both_sides" && phase === "AI") {
        if (s === "botInjectFinal") setImmediate(startGuard);
        else if (s === "botInjectError") {
          if (creator !== null) {
            retired.push(creator);
            creator = null;
          }
          if (aiRetries < 3) {
            aiRetries++;
            log2("AI creator retry " + aiRetries + ": " + (p.error || ""));
            setTimeout(() => {
              if (phase === "AI") startBothSides();
            }, 2e3);
          } else setPhase("PLAYING", "AI creation failed; the match keeps running.");
        }
      }
    }
    function snapshot() {
      return { phase, busy, unlocked, seeded, lastSnap, req };
    }
    return {
      prepareMenu,
      unlockAll,
      play,
      saveLoadouts,
      snapshot,
      runLua: (name, src, ms = 2e4) => lua(name, src, ms, true),
      openGearUp: async () => {
        if (phase !== "MENU") return "Gear Up is only in the main menu";
        if (matchCount === 0 && !chainOn()) return "Play one match first, then come back to the main menu for Gear Up";
        const r = await unlockAll({ open: true, catalog: true });
        return r;
      },
      get phase() {
        return phase;
      },
      get frontendStarted() {
        return frontendStarted;
      },
      get nextPlayRestarts() {
        return (catalogRegistered || matchCount > 0 || frontendStarted && !ROOM_INPLACE) && (!chainOn() || roomBlocksChain());
      },
      get matchActive() {
        return ["HOSTING", "PARTY", "AI", "PLAYING", "RESTARTING"].includes(phase);
      }
    };
  }


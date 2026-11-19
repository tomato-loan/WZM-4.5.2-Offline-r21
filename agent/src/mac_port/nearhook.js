  // mac_port/nearhook.js
  var fragileSet = null;
  function isFragile(t) {
    if (fragileSet === null) {
      const base = Process.getModuleByName("libgame.so").base;
      fragileSet = new Set(FRAGILE.map((o) => base.add(o).toString()));
    }
    return fragileSet.has(t.toString());
  }
  var RELAYS_ENABLED = false;
  var relays = /* @__PURE__ */ new Map();
  var caveCursor = null;
  var RELAY_BYTES = 48;
  var RANGE = 120 * 1024 * 1024;
  function distance(a, b) {
    return a.compare(b) >= 0 ? Number(a.sub(b).toString()) : Number(b.sub(a).toString());
  }
  function cavesReady() {
    if (caveCursor !== null) return caveCursor;
    caveCursor = [];
    const base = Process.getModuleByName("libgame.so").base;
    for (const [off, size] of CAVES) {
      const a = base.add(off);
      try {
        const bytes = new Uint8Array(a.readByteArray(size));
        if (bytes.every((b) => b === 0)) caveCursor.push({ addr: a, end: a.add(size) });
      } catch (_) {
      }
    }
    return caveCursor;
  }
  function takeRelay(site) {
    let best = null, bestDist = Infinity;
    for (const c of cavesReady()) {
      if (c.end.sub(c.addr).compare(ptr(RELAY_BYTES)) < 0) continue;
      const d = distance(c.addr, site);
      if (d < RANGE && d < bestDist) {
        best = c;
        bestDist = d;
      }
    }
    if (best === null) return null;
    const r = best.addr;
    best.addr = best.addr.add(RELAY_BYTES);
    return r;
  }
  function buildRelay(site) {
    const key = site.toString();
    if (relays.has(key)) return relays.get(key);
    const relay = takeRelay(site);
    if (relay === null) throw new Error("no code cave within reach of " + site);
    Memory.patchCode(relay, RELAY_BYTES, (code3) => {
      const w = new Arm64Writer(code3, { pc: relay });
      for (let i = 0; i < 4; i++) w.putNop();
      const r = new Arm64Relocator(site, w);
      if (r.readOne() === 0) throw new Error("cannot relocate first instruction at " + site);
      r.writeOne();
      if (!r.eob) w.putBImm(site.add(4));
      w.flush();
      r.dispose();
      w.dispose();
    });
    Memory.patchCode(site, 4, (code3) => {
      const w = new Arm64Writer(code3, { pc: site });
      w.putBImm(relay);
      w.flush();
      w.dispose();
    });
    relays.set(key, relay);
    return relay;
  }
  function patchTargetFor(address, size) {
    const r = relayFor(address);
    return r !== null && size === 4 ? r.add(16) : ptr(address);
  }
  function relayFor(target) {
    return relays.get(ptr(target).toString()) || null;
  }
  function attachAnywhere(target, callbacks, data) {
    const t = ptr(target);
    const existing = RELAYS_ENABLED ? relayFor(t) || (isFragile(t) ? buildRelay(t) : null) : null;
    if (existing !== null) return data === void 0 ? Interceptor.attach(existing, callbacks) : Interceptor.attach(existing, callbacks, data);
    try {
      return data === void 0 ? Interceptor.attach(t, callbacks) : Interceptor.attach(t, callbacks, data);
    } catch (e) {
      if (!RELAYS_ENABLED || !/unable to intercept/i.test(String(e))) throw e;
      const relay = buildRelay(t);
      return data === void 0 ? Interceptor.attach(relay, callbacks) : Interceptor.attach(relay, callbacks, data);
    }
  }
  function replaceAnywhere(target, replacement, data, fast = false) {
    const t = ptr(target);
    const call = (at) => fast ? Interceptor.replaceFast(at, replacement) : data === void 0 ? Interceptor.replace(at, replacement) : Interceptor.replace(at, replacement, data);
    const existing = RELAYS_ENABLED ? relayFor(t) || (isFragile(t) ? buildRelay(t) : null) : null;
    if (existing !== null) return { at: existing, result: call(existing) };
    try {
      return { at: t, result: call(t) };
    } catch (e) {
      if (!RELAYS_ENABLED || !/unable to intercept/i.test(String(e))) throw e;
      const relay = buildRelay(t);
      return { at: relay, result: call(relay) };
    }
  }


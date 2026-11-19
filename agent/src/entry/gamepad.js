  // Gamepad: native by default. "Script" mode hooks the two input entry points and tracks latency
  var PAD_SKIP = /uinput|fpc|goodix|fingerprint|consumer control|smart ?band|band|watch|vforce|keyboard|mouse|touchpad/i;
  var padInput = createPadInput();
  function createPadInput() {
    const J2 = frida_java_bridge_default;
    let started = false, hooks = null, pads = {}, ignored = {}, dvarBusy = false;
    let lag = { keys: 0, motions: 0, sum: 0, n: 0, max: 0, slow: 0 };
    const padSource = (s) => (s & 0x401) === 0x401 || (s & 0x1000010) === 0x1000010;
    function describe(d, src) {
      return d.getName() + " src=0x" + (src >>> 0).toString(16) + " vid=" + d.getVendorId() + " pid=" + d.getProductId();
    }
    // Device list only, input untouched
    function scan() {
      const IM = J2.use("android.view.InputDevice");
      const ids = IM.getDeviceIds();
      const found = {}, skipped = {};
      for (let i = 0; i < ids.length; i++) {
        const d = IM.getDevice(ids[i]);
        if (d === null) continue;
        const src = d.getSources();
        if (!padSource(src)) continue;
        const name = String(d.getName());
        if (d.isVirtual() || PAD_SKIP.test(name)) skipped[ids[i]] = describe(d, src);
        else found[ids[i]] = describe(d, src);
      }
      return { found, ignored: skipped };
    }
    function rescan(first) {
      let r;
      try {
        r = scan();
      } catch (e) {
        if (first) log("pad: devices " + e);
        return;
      }
      if (first) {
        const list = Object.values(r.found), skip = Object.values(r.ignored);
        log("pad: devices " + (list.length ? list.join("; ") : "none"));
        if (skip.length) log("pad: ignored " + skip.join("; "));
      } else {
        for (const id in r.found) if (!(id in pads)) log("pad: connected " + r.found[id]);
        for (const id in pads) if (!(id in r.found)) log("pad: disconnected " + pads[id]);
        for (const id in r.ignored) if (!(id in ignored)) log("pad: ignored " + r.ignored[id]);
      }
      pads = r.found;
      ignored = r.ignored;
    }
    function hook() {
      if (hooks !== null) return;
      let Act;
      try {
        Act = J2.use("com.activision.game.MainActivity");
      } catch (_) {
        Act = J2.use("android.app.Activity");
      }
      const SC = J2.use("android.os.SystemClock");
      let keys = 0;
      const isPad = (e) => padSource(e.getSource());
      const note = (e, motion) => {
        const ms = SC.uptimeMillis() - e.getEventTime();
        if (motion) lag.motions++;
        else lag.keys++;
        if (ms < 0 || ms > 6e4) return;
        lag.sum += ms;
        lag.n++;
        if (ms > lag.max) lag.max = ms;
        if (ms > 30) lag.slow++;
      };
      const k = Act.dispatchKeyEvent.overload("android.view.KeyEvent");
      const m = Act.dispatchGenericMotionEvent.overload("android.view.MotionEvent");
      // Xbox pads over Bluetooth report the triggers as BRAKE/GAS and the d-pad as HAT axes.
      const ME = J2.use("android.view.MotionEvent");
      const PP = J2.use("android.view.MotionEvent$PointerProperties");
      const PC = J2.use("android.view.MotionEvent$PointerCoords");
      const AX = { x: 0, y: 1, z: 11, rz: 14, hx: 15, hy: 16, lt: 17, rt: 18, gas: 22, brake: 23 };
      let shown = 0;
      try {
        k.implementation = function (e) {
          const pad = isPad(e);
          if (pad) note(e, false);
          const r = k.call(this, e);
          if (pad && keys < 30) {
            keys++;
            log("pad key " + e.getKeyCode() + " act " + e.getAction() + " src 0x" + (e.getSource() >>> 0).toString(16) + " handled " + r + " in " + this.getClass().getName());
          }
          return r;
        };
        m.implementation = function (e) {
          if (!isPad(e)) return m.call(this, e);
          note(e, true);
          if (e.getActionMasked() !== 2) return m.call(this, e);
          let ev = e;
          try {
            const g = (a) => e.getAxisValue(a);
            const lt = Math.max(g(AX.lt), g(AX.brake)), rt = Math.max(g(AX.rt), g(AX.gas));
            if (shown < 25) {
              const nz = [];
              for (const n in AX) {
                const v = g(AX[n]);
                if (Math.abs(v) > 0.2) nz.push(n + "=" + v.toFixed(2));
              }
              if (nz.length) {
                shown++;
                log("pad axes " + nz.join(" "));
              }
            }
            if ((lt > 0.01 && g(AX.lt) < 0.01) || (rt > 0.01 && g(AX.rt) < 0.01)) {
              const n = e.getPointerCount();
              const pps = [], pcs = [];
              for (let i = 0; i < n; i++) {
                const pp = PP.$new(), pc = PC.$new();
                e.getPointerProperties(i, pp);
                e.getPointerCoords(i, pc);
                pc.setAxisValue(AX.lt, lt);
                pc.setAxisValue(AX.rt, rt);
                pps.push(pp);
                pcs.push(pc);
              }
              ev = ME.obtain(e.getDownTime(), e.getEventTime(), e.getAction(), n, J2.array("android.view.MotionEvent$PointerProperties", pps), J2.array("android.view.MotionEvent$PointerCoords", pcs), e.getMetaState(), e.getButtonState(), e.getXPrecision(), e.getYPrecision(), e.getDeviceId(), e.getEdgeFlags(), e.getSource(), e.getFlags());
            }
          } catch (err) {
            if (shown < 30) {
              shown++;
              log("pad map: " + err);
            }
          }
          const r = m.call(this, ev);
          if (ev !== e) ev.recycle();
          return r;
        };
      } catch (e) {
        k.implementation = null;
        m.implementation = null;
        throw e;
      }
      hooks = { k, m };
      log("pad probe on");
    }
    function unhook() {
      if (hooks === null) return;
      hooks.k.implementation = null;
      hooks.m.implementation = null;
      hooks = null;
      flushLag();
      log("pad probe off");
    }
    function flushLag() {
      const l = lag;
      if (l.keys + l.motions === 0) return;
      lag = { keys: 0, motions: 0, sum: 0, n: 0, max: 0, slow: 0 };
      const avg = l.n ? (l.sum / l.n).toFixed(1) : "?";
      log("pad lag: keys " + l.keys + " motions " + l.motions + " avg " + avg + " ms max " + l.max + " ms, over 30 ms " + l.slow);
    }
    function modeLine() {
      return state.padMode === 1 ? "pad mode script (hooks on)" : "pad mode native (no input hooks)";
    }
    // In-game gamepad switch, read only
    const GPAD_LUA = [
      "local p='cg.player.gpadEnabled'",
      "local function try(f) local ok,v=pcall(f) if ok and v~=nil then return v end end",
      "local E,L=Engine,LUI",
      "local v,how",
      "if E and E.GetModel and E.GetModelValue then",
      " v=try(function() local root=(E.GetModelForController and E.GetModelForController(0)) or (E.GetGlobalModel and E.GetGlobalModel()) local m=root and E.GetModel(root,p) return m and E.GetModelValue(m) end)",
      " if v~=nil then how='engine' end",
      "end",
      "for _,k in ipairs({'DataSourceInControllerModel','DataSourceInGlobalModel'}) do",
      " local c=L and L[k]",
      " if v==nil and c and c.new then v=try(function() return c.new(p):GetValue(0) end) if v~=nil then how=k end end",
      "end",
      "if v==nil then return 'not found' end",
      "return tostring(v)..' ('..how..')'"
    ].join("\n");
    function checkDvar() {
      if (dvarBusy || Object.keys(pads).length === 0) return;
      if (session.phase !== "MENU" && !session.matchActive) return;
      if (session.snapshot().busy) return;
      dvarBusy = true;
      session.runLua("gpad", GPAD_LUA, 1e4).then((out) => {
        log("pad dvar cg.player.gpadEnabled = " + String(out.result ?? out.exception ?? "?").slice(0, 120));
      }, (e) => log("pad dvar cg.player.gpadEnabled: " + e)).finally(() => {
        dvarBusy = false;
      });
    }
    return {
      // Call inside Java.perform
      start() {
        if (started) return;
        started = true;
        log(modeLine());
        rescan(true);
        if (state.padMode === 1) {
          try {
            hook();
          } catch (e) {
            log("pad probe: " + e);
          }
        }
        setInterval(() => {
          if (state.disposing || !J2.available) return;
          J2.perform(() => rescan(false));
        }, 1e4);
        setInterval(flushLag, 1e4);
        setInterval(checkDvar, 3e4);
      },
      // Toggled from the panel on the UI thread; on failure it waits for the next launch
      apply() {
        if (!started) return;
        onUi(() => {
          try {
            if (state.padMode === 1) hook();
            else unhook();
            log(modeLine());
          } catch (e) {
            log("pad mode switch failed, applies next launch: " + e);
            toast("Takes effect next launch");
          }
        });
      }
    };
  }

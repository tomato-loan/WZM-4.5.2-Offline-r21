// Runs loader/loader.js against a fake Frida File/Script.
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const tpl = fs.readFileSync(path.join(__dirname, "..", "loader", "loader.js"), "utf8");
const HOT = "/data/user/0/com.activision.callofduty.warzone/files/wzm_hot";

function run(files, opts = {}) {
  const src = tpl.replace("@HOT_DIR@", "wzm_hot").replace("@BUILTIN_BUILD@", "2510")
    .replace("@APK@", "r21").replace("@CHANNEL@", "prod");
  const fsys = Object.assign({}, files);
  const evaluated = [];
  const g = {};
  const File = function (p) { this.p = p; this.buf = ""; };
  File.readAllText = (p) => { if (!(p in fsys)) throw new Error("ENOENT"); return fsys[p]; };
  File.prototype.write = function (t) { this.buf += t; };
  File.prototype.close = function () { fsys[this.p] = this.buf; };
  const Script = {
    evaluate(name, code) {
      evaluated.push(name);
      if (opts.hotThrows && name === "/wzm/agent_hot.js") throw new Error("boom");
    }
  };
  new Function("globalThis", "File", "Script", "BUNDLE", src)(g, File, Script, "BUILTIN");
  return { g, fsys, evaluated };
}

const big = "x".repeat(2e5);

let r = run({});
assert.deepStrictEqual(r.evaluated, ["/wzm/agent.js"]);
assert.strictEqual(r.g.WZM_BOOT.from, "builtin");
assert.strictEqual(r.g.WZM_APK, "r21");

r = run({ [HOT + "/meta.json"]: '{"build":2516}', [HOT + "/agent.js"]: big });
assert.deepStrictEqual(r.evaluated, ["/wzm/agent_hot.js"]);
assert.strictEqual(r.g.WZM_BOOT.build, 2516);
assert.strictEqual(r.fsys[HOT + "/boots"], "1");

r = run({ [HOT + "/meta.json"]: '{"build":2500}', [HOT + "/agent.js"]: big });
assert.deepStrictEqual(r.evaluated, ["/wzm/agent.js"], "older hot script must be ignored");

r = run({ [HOT + "/meta.json"]: '{"build":2516}', [HOT + "/agent.js"]: big, [HOT + "/boots"]: "3" });
assert.deepStrictEqual(r.evaluated, ["/wzm/agent.js"]);
assert.strictEqual(JSON.parse(r.fsys[HOT + "/meta.json"]).bad, 2516);

r = run({ [HOT + "/meta.json"]: '{"build":2516}', [HOT + "/agent.js"]: big }, { hotThrows: true });
assert.deepStrictEqual(r.evaluated, ["/wzm/agent_hot.js", "/wzm/agent.js"]);
assert.strictEqual(r.g.WZM_BOOT.from, "builtin");
assert.ok(r.g.WZM_BOOT.hotError);

r = run({ [HOT + "/meta.json"]: '{"build":2516}', [HOT + "/agent.js"]: "short" });
assert.deepStrictEqual(r.evaluated, ["/wzm/agent.js"], "truncated hot file must be ignored");

r = run({ [HOT + "/meta.json"]: "{broken" });
assert.deepStrictEqual(r.evaluated, ["/wzm/agent.js"]);

r = run({ "/data/user/0/com.activision.callofduty.warzone/files/wzm_agent_override.js": big });
assert.deepStrictEqual(r.evaluated, ["/wzm/agent_override.js"]);

console.log("loader cases ok");

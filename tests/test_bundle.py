import os
import re
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import bundle  # noqa: E402

mods = bundle.modules()
for m in mods:
    assert os.path.isfile(os.path.join(ROOT, "agent", "src", m)), "missing module " + m
assert len(mods) == len(set(mods)), "duplicate module"
assert mods[0] == "prelude.js" and mods[-1] == "entry/boot.js"

with tempfile.TemporaryDirectory() as d:
    out = os.path.join(d, "agent.js")
    subprocess.run([sys.executable, os.path.join(ROOT, "tools", "bundle.py"), "2999", "-o", out,
                    "--token", "t0ken", "--site", "https://example.com/"], check=True, capture_output=True)
    s = open(out, encoding="utf-8").read()
    assert s.count("var BUILD = 2999;") == 1
    assert 'var VERSION = "r21";' in s
    assert 'var SITE = "https://example.com";' in s
    assert 'var LOG_TOKEN = "t0ken";' in s
    assert "__WZM_SITE__" not in s and "__WZM_LOG_TOKEN__" not in s
    assert s.startswith("(() => {") and s.rstrip().endswith("})();")
    subprocess.run(["node", "--check", out], check=True)

    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "bundle.py"), "3000", "-o", out],
                       capture_output=True, env={k: v for k, v in os.environ.items() if k != "WZM_LOG_TOKEN"})
    assert r.returncode != 0, "bundle must refuse to build without a token"

src = open(os.path.join(ROOT, "agent", "src", "entry", "actions.js"), encoding="utf-8").read()
assert "eval)(text2)" not in src, "remote probe eval came back"
print("modules", len(mods))

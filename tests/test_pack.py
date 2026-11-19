import os
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import pack  # noqa: E402

agent = 'var a = `x ${y}`;\nvar b = "\\\\`";\n' * 50
with tempfile.TemporaryDirectory() as d:
    a, so, back = os.path.join(d, "a.js"), os.path.join(d, "s.so"), os.path.join(d, "b.js")
    open(a, "w", encoding="utf-8").write(agent)
    for ch in ("prod", "test"):
        pack.pack(a, os.path.join(ROOT, "loader", "loader.js"), so, 2516, ch)
        raw = open(so, encoding="utf-8").read()
        head, size, rest = raw.split("\n", 3)[0], raw.split("\n", 3)[1], raw.split("\n", 3)[3]
        assert head == "\U0001f4e6"
        assert int(size.split()[0]) == len(rest.encode("utf-8"))
        assert "@BUILTIN_BUILD@" not in rest and "BUILTIN_BUILD = 2516;" in rest
        assert ('"wzm_hot_test"' in rest or "/wzm_hot_test" in rest) == (ch == "test")
        pack.unpack(so, back)
        assert open(back, encoding="utf-8").read() == agent
print("ok")

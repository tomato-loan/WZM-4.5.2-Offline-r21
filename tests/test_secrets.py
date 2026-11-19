import os
import re
import subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BAD = [
    re.compile(r"(?i)token[\"']?\s*[:=]\s*[\"'][0-9a-f]{16,}"),   # hard-coded tokens
    re.compile(r"(?i)(passw(or)?d|授权码)\s*[:=]\s*\S{6,}"),
    re.compile(r"\b70\.39\.\d+\.\d+\b"),
    re.compile(r"BEGIN (RSA |EC )?PRIVATE KEY"),
]
ALLOW = ("vendor/", "tests/test_secrets.py")
SKIP_EXT = (".png", ".jpg", ".webp", ".woff2")

hits = []
for base, _, files in os.walk(ROOT):
    if "/.git" in base or "/dist" in base:
        continue
    for f in files:
        p = os.path.join(base, f)
        rel = os.path.relpath(p, ROOT)
        if rel.endswith(SKIP_EXT) or any(a in rel for a in ALLOW):
            continue
        s = open(p, encoding="utf-8", errors="ignore").read()
        for rx in BAD:
            for m in rx.finditer(s):
                line = s[: m.start()].count("\n") + 1
                hits.append("%s:%d %s" % (rel, line, m.group(0)[:40]))
for ext in (".apk", ".jks", ".keystore", ".so"):
    for base, _, files in os.walk(ROOT):
        hits += [os.path.join(base, f) for f in files if f.endswith(ext) and "/.git" not in base]
assert not hits, "\n".join(hits)
print("clean")

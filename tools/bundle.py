#!/usr/bin/env python3
"""Concatenate agent/src into one Frida script."""
import argparse
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AGENT = os.path.join(ROOT, "agent")


def modules():
    with open(os.path.join(AGENT, "modules.txt"), encoding="utf-8") as f:
        return [x.strip() for x in f if x.strip() and not x.startswith("#")]


def concat():
    return "".join(open(os.path.join(AGENT, "src", m), encoding="utf-8").read() for m in modules())


def sub_once(pattern, repl, s):
    out, n = re.subn(pattern, repl, s, count=1)
    if n != 1:
        sys.exit("pattern not found: " + pattern)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("build", type=int)
    ap.add_argument("-o", "--out")
    ap.add_argument("--version", default="r21")
    ap.add_argument("--site", default=os.environ.get("WZM_SITE", "https://wzm.tomato.loan"))
    ap.add_argument("--token", default=os.environ.get("WZM_LOG_TOKEN", ""))
    ap.add_argument("--no-token", action="store_true", help="leave the log token placeholder (tests)")
    a = ap.parse_args()

    if not a.token and not a.no_token:
        sys.exit("set WZM_LOG_TOKEN or pass --token (same value as the server's log.php)")

    s = concat()
    s = sub_once(r'var VERSION = "[^"]*";', 'var VERSION = "%s";' % a.version, s)
    s = sub_once(r"var BUILD = \d+;", "var BUILD = %d;" % a.build, s)
    s = s.replace('"__WZM_SITE__"', '"%s"' % a.site.rstrip("/"))
    if a.token:
        s = s.replace('"__WZM_LOG_TOKEN__"', '"%s"' % a.token)

    out = a.out or os.path.join(ROOT, "dist", "agent-%d.js" % a.build)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        f.write(s)
    print(out)


if __name__ == "__main__":
    main()

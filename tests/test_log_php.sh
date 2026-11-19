#!/usr/bin/env bash
# Needs PHP 8+. Exit 77 (skip) when it is not installed.
set -eu
cd "$(dirname "$0")/.."
PHP=${PHP:-$(command -v php8.2 || command -v php82 || command -v php || true)}
[ -n "$PHP" ] && "$PHP" -r 'exit(PHP_MAJOR_VERSION >= 8 ? 0 : 1);' || exit 77

T=$(mktemp -d); trap 'kill $PID 2>/dev/null; rm -rf "$T"' EXIT
mkdir -p "$T/root/api" "$T/logs"
cp server/api/log.php "$T/root/api/"
PORT=$((20000 + RANDOM % 20000))
WZM_LOG_TOKEN=secret WZM_LOG_DIR="$T/logs" "$PHP" -S 127.0.0.1:$PORT -t "$T/root" > /dev/null 2>&1 &
PID=$!
sleep 1
U=http://127.0.0.1:$PORT/api/log.php
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

[ "$(code "$U")" = 405 ]
[ "$(code -X POST -d x "$U")" = 403 ]
[ "$(code -X POST -H 'X-WZM-Token: nope' -d x "$U")" = 403 ]
[ "$(code -X POST -H 'X-WZM-Token: secret' --data-binary '' "$U")" = 400 ]
printf '\x1f\x8bbroken' > "$T/bad.gz"
[ "$(code -X POST -H 'X-WZM-Token: secret' --data-binary @"$T/bad.gz" "$U")" = 400 ]
head -c 3200000 /dev/zero > "$T/big"
[ "$(code -X POST -H 'X-WZM-Token: secret' --data-binary @"$T/big" "$U")" = 413 ]

printf 'device vivo V2425A, Android 16 (API 36)\nhello\n' | gzip > "$T/ok.gz"
[ "$(code -X POST -H 'X-WZM-Token: secret' -H 'X-WZM-Device: 06711f92065e6632' \
      -H 'X-WZM-Reason: manual' -H 'X-WZM-Build: r21.2516' --data-binary @"$T/ok.gz" "$U")" = 200 ]
d="$T/logs/vivo-V2425A_06711f92065e6632"
[ -d "$d" ] && ls "$d" | grep -q '_manual_r21.2516.txt.gz$'
grep -q '机型: vivo V2425A' "$d/info.txt"
grep -q 'vivo-V2425A_06711f92065e6632' "$T/logs/index.txt"

# same device again lands in the same folder
[ "$(code -X POST -H 'X-WZM-Token: secret' -H 'X-WZM-Device: 06711f92065e6632' --data-binary 'plain' "$U")" = 200 ]
[ "$(ls -d "$T"/logs/*/ | wc -l)" = 1 ]
grep -q '上传次数: 2' "$d/info.txt"
echo ok

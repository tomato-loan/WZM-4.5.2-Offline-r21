#!/usr/bin/env bash
# Swap libgadget.script.so in the base APK and re-sign it.
# usage: build_apk.sh <libgadget.script.so> <out.apk>
set -euo pipefail

SO=${1:?script .so}
OUT=${2:?output apk}
: "${BASE_APK:?path to the r19/7723 base apk}"
: "${KEYSTORE:?keystore (.jks)}"
: "${KS_PASS_FILE:?file holding the keystore password}"
KS_ALIAS=${KS_ALIAS:-wzm}
BT=${BUILD_TOOLS:-$ANDROID_HOME/build-tools/35.0.0}

[ -f "$SO" ] || { echo "missing $SO" >&2; exit 1; }

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

mkdir -p "$WORK/stage/lib/arm64-v8a"
cp "$SO" "$WORK/stage/lib/arm64-v8a/libgadget.script.so"
cp "$BASE_APK" "$WORK/work.apk"
zip -q -d "$WORK/work.apk" 'META-INF/*.SF' 'META-INF/*.RSA' 'META-INF/MANIFEST.MF' || true
(cd "$WORK/stage" && zip -q -0 -X ../work.apk lib/arm64-v8a/libgadget.script.so)

"$BT/zipalign" -f -P 16 4 "$WORK/work.apk" "$WORK/aligned.apk"
# v2 + v3 only; same key as the installed build or players cannot update in place
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-pass "file:$KS_PASS_FILE" --ks-key-alias "$KS_ALIAS" \
  --v1-signing-enabled false --v2-signing-enabled true --v3-signing-enabled true \
  --out "$OUT" "$WORK/aligned.apk"
rm -f "$OUT.idsig"

"$BT/apksigner" verify --print-certs "$OUT" | grep -m1 "SHA-256"
"$BT/zipalign" -c -P 16 4 "$OUT" && echo "align ok"
unzip -p "$OUT" lib/arm64-v8a/libgadget.script.so | grep -ao 'var BUILD = [0-9]*;\|BUILTIN_BUILD = [0-9]*;' | sort -u
ls -l "$OUT"

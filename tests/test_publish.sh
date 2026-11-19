#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
mkdir -p "$T/site/hot/test"
python3 tools/bundle.py 2516 -o "$T/a2516.js" --token t > /dev/null
python3 tools/bundle.py 2515 -o "$T/a2515.js" --token t > /dev/null
python3 tools/bundle.py 2517 -o "$T/ph.js" --no-token > /dev/null
export SITE_ROOT="$T/site" SITE_OWNER="$(id -u):$(id -g)"

bash tools/publish_hot.sh "$T/a2516.js" 2516 > /dev/null
grep -q '"build": 2516' "$T/site/hot/manifest.json"
sha=$(grep -oP '"sha256": "\K[0-9a-f]+' "$T/site/hot/manifest.json")
[ "$sha" = "$(sha256sum "$T/site/hot/agent-2516.js" | cut -c1-64)" ]

! bash tools/publish_hot.sh "$T/a2516.js" 2516 2> /dev/null   # same build
! bash tools/publish_hot.sh "$T/a2515.js" 2515 2> /dev/null   # lower build
! bash tools/publish_hot.sh "$T/a2516.js" 2600 2> /dev/null   # BUILD mismatch
! bash tools/publish_hot.sh "$T/ph.js" 2517 2> /dev/null      # placeholder token
grep -q '"build": 2516' "$T/site/hot/manifest.json"

python3 tools/bundle.py 9007 -o "$T/t.js" --token t > /dev/null
bash tools/publish_hot.sh "$T/t.js" 9007 test > /dev/null
grep -q '"version": "r21t"' "$T/site/hot/test/manifest.json"
grep -q '"build": 2516' "$T/site/hot/manifest.json"
echo ok

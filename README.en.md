<p align="center"><img src="docs/images/logo.jpg" width="96" height="96" alt=""></p>

<h1 align="center">WZM 4.5.2 Offline r21</h1>

<p align="center">Core scripts and build tools for the offline r21 build of Call of Duty: Warzone Mobile 4.5.2</p>

<p align="center"><a href="https://wzm.tomato.loan">wzm.tomato.loan</a>　<a href="https://b23.tv/1WXf8VS">Install video (Bilibili, Chinese)</a>　<a href="README.md">中文</a></p>

---

> The code has moved on to r22, see [tomato-loan/WZM-4.5.2-Offline-r22](https://github.com/tomato-loan/WZM-4.5.2-Offline-r22). This r21 code stays for reference and is no longer updated.

The official servers shut down on 17 April 2026. The offline build loads a Frida script inside the game process, skips the online login and starts a match host on the phone itself. You and the bots connect to that local host, so no server is involved in playing.

This repository holds the full r21 source: the in-game agent, the loader, bundling and packaging tools, hot update publishing, the log endpoint, the website, and a cloud server deployment guide (Chinese).

r21 is a modified edition of the r19 source published by Pixel Gamer 4k. AI models were used to assist the reverse engineering.

## Contents

| Path | What it is |
|---|---|
| `agent/src` | The agent, split into modules; `agent/modules.txt` is the concat order |
| `loader/loader.js` | Picks the built-in or the hot-updated agent |
| `tools/` | `bundle.py`, `pack.py`, `build_apk.sh`, `publish_hot.sh`, `auto_publish.sh` |
| `server/` | `api/log.php`, nginx rules, website and panel config files |
| `tests/` | Regression and smoke tests, `bash tests/run.sh` |
| `docs/` | Deployment, architecture, build, hot update, testing |

No game files are included: no APK, `libgame.so`, game assets, Frida Gadget binary, signing key or player logs. Building an APK needs your own legally obtained copy of 4.5.2.

## Quick start

```bash
bash tests/run.sh
export WZM_LOG_TOKEN=same-value-as-log.php
python3 tools/bundle.py 2517
SITE_ROOT=/var/www/site bash tools/publish_hot.sh dist/agent-2517.js 2517 test
```

Builds only go up. Phones never downgrade.

## Authors

| | |
|---|---|
| <img src="docs/images/author-pixelgamer4k.webp" width="64" alt=""> | **Pixel Gamer 4k**, original author. Reverse engineering, offline boot and local hosting come from his work. X [@4k_isn](https://x.com/4k_isn), source [Pixelgamer4k/WZM-4.5.2-offline-source](https://github.com/Pixelgamer4k/WZM-4.5.2-offline-source) |
| <img src="docs/images/author-tomato.webp" width="64" alt=""> | **番茄酱诶**, Chinese edition. Hot updates, experimental features, crash recovery and translation. QQ 3758208070, [Bilibili](https://b23.tv/s2fNWzc) |

## Notice

Free to share, not for sale. Call of Duty and its game files belong to Activision. This project is not affiliated with Activision and is for study and research only. The upstream r19 source carries no license and this repository keeps that status; contact the authors before redistributing.

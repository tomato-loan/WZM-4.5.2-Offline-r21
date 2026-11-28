<p align="center"><img src="docs/images/logo.jpg" width="96" height="96" alt=""></p>

<h1 align="center">WZM 4.5.2 Offline r21</h1>

<p align="center">《使命召唤：战区》手游 4.5.2 离线版 r21 的核心脚本与构建工具</p>

<p align="center"><a href="https://wzm.tomato.loan">官网 wzm.tomato.loan</a>　<a href="https://b23.tv/1WXf8VS">安装教程视频</a>　<a href="README.en.md">English</a></p>

---

> 仓库代码已更新至 r22，请前往 r22 仓库查看：[tomato-loan/WZM-4.5.2-Offline-r22](https://github.com/tomato-loan/WZM-4.5.2-Offline-r22)。这里的 r21 代码保留做参考，不再更新。

官方服务器于 2026 年 4 月 17 日关闭。离线版在游戏进程内加载一段 Frida 脚本，让游戏跳过在线登录，在手机本地启动对局主机，玩家与人机都连接到这台本地主机。打游戏的全过程不需要任何服务器。

本仓库是 r21 的完整源码：游戏内脚本（agent）、加载器、合包与打包工具、热更新发布脚本、日志接口、官网文件，以及一份云服务器部署教程。

r21 基于 Pixel Gamer 4k 公开的 r19 源码改版。逆向分析过程中使用了 AI 模型辅助。

| | |
|---|---|
| ![](docs/images/shot-1.webp) | ![](docs/images/shot-2.webp) |
| ![](docs/images/shot-3.webp) | ![](docs/images/shot-5.webp) |

## 功能

| 项 | 说明 |
|---|---|
| 离线启动 | 跳过停服公告与在线登录，直接进入主菜单 |
| 本地对局 | 7 张地图、6 种模式，人机敌我各 0 到 6 个，四档难度 |
| 全解锁 | 枪械、配件、干员、皮肤、迷彩、等级 |
| 配装保存 | Gear Up 中的五套配装与干员选择在重启后保留 |
| 画面设置 | 分辨率、动态分辨率、帧率上限、抗锯齿、锐化、纹理、阴影等，可单独调整 |
| 第三人称 | 对局中可切换 |
| 悬浮球面板 | 对局 / 画面 / 工具 / 关于四页，中文界面，文字由服务器 `texts.txt` 下发 |
| 热更新 | 启动后检查 `hot/manifest.json`，下载并校验 sha256，下次启动生效 |
| 日志上传 | 卡住、闪退后下次启动自动上传，也可在工具页手动上传 |
| 启动守护 | 黑屏卡住时记录线程状态，必要时自动重开一次 |

## 安装

普通玩家不需要本仓库。安装包和数据包请从官网下载，步骤见教程视频：

- 官网：<https://wzm.tomato.loan>
- 视频：[WZM 4.5.2 r21 安装及食用教程（哔哩哔哩）](https://b23.tv/1WXf8VS)

手机要求：arm64-v8a，Android 13 及以上，内存 4 GB 以上，支持 Vulkan，预留约 14 GB 存储空间。

本仓库不包含游戏安装包、`libgame.so`、游戏资源、Frida Gadget 二进制、签名文件和玩家日志。构建 APK 需要自备合法取得的 4.5.2 安装包。

## 目录

```
agent/
  modules.txt          合包顺序
  src/
    vendor/            frida-java-bridge 与 Node shim（第三方，未改动）
    native_boot.js     引擎入口校验与原生启动
    fence_embedded.js  在线检查的本地应答
    mac_port/          对局流程、本地主机、画质、第三人称（源自 r19）
    entry/             r21 外壳：配置、保护、状态、网络、热更新、面板、手柄、启动守护
loader/loader.js       加载器模板：选择内置脚本或热更新脚本
tools/
  bundle.py            合包，注入版本号、站点地址、日志 token
  pack.py              生成 libgadget.script.so
  build_apk.sh         替换脚本并重签 APK
  publish_hot.sh       发布热更新（正式 / 测试通道）
  auto_publish.sh      cron 任务，version.txt 版本号变大时自动发布
server/
  api/log.php          日志上传接口
  nginx/               nginx 规则与站点配置示例
  site/                官网与面板配置文件
tests/                 回归与冒烟测试
docs/                  文档
```

## 快速开始

```bash
git clone https://github.com/tomato-loan/WZM-4.5.2-Offline-r21.git
cd WZM-4.5.2-Offline-r21

bash tests/run.sh                                   # 全部测试

export WZM_LOG_TOKEN=与服务器 log.php 相同的值
python3 tools/bundle.py 2517                        # 输出 dist/agent-2517.js
SITE_ROOT=/www/wwwroot/你的站点 bash tools/publish_hot.sh dist/agent-2517.js 2517 test
```

热更新版本号只增不减，手机不会降级。新脚本先发测试通道，确认后再用更大的号发正式。

## 文档

| 文档 | 内容 |
|---|---|
| [docs/deploy.md](docs/deploy.md) | 云服务器部署教程，附本项目服务器的实际配置 |
| [docs/architecture.md](docs/architecture.md) | 启动流程、模块划分、热更新与日志链路 |
| [docs/build.md](docs/build.md) | 合包、打包、重签 APK |
| [docs/hot-update.md](docs/hot-update.md) | 热更新发布、回退与测试通道 |
| [docs/testing.md](docs/testing.md) | 测试项目与运行方法 |

## 作者

<table>
<tr>
<td width="96" align="center"><img src="docs/images/author-pixelgamer4k.webp" width="72" height="72" alt=""></td>
<td>
<b>Pixel Gamer 4k</b>　原作者<br>
4.5.2 离线版的原作者。本体逆向、离线启动、本地开房等都出自他的工作。<br>
X <a href="https://x.com/4k_isn">@4k_isn</a>　源码 <a href="https://github.com/Pixelgamer4k/WZM-4.5.2-offline-source">Pixelgamer4k/WZM-4.5.2-offline-source</a>
</td>
</tr>
<tr>
<td width="96" align="center"><img src="docs/images/author-tomato.webp" width="72" height="72" alt=""></td>
<td>
<b>番茄酱诶</b>　中文改版<br>
维护这个中文改版，负责热更新、实验性功能、崩溃恢复和汉化。<br>
QQ 3758208070　<a href="https://b23.tv/s2fNWzc">哔哩哔哩</a>　<a href="https://wzm.tomato.loan">wzm.tomato.loan</a>
</td>
</tr>
</table>

## 声明

本项目免费分享，禁止倒卖。《使命召唤》及相关商标、游戏文件版权归 Activision 所有，本项目与官方无关，仅供学习与研究。

原作者的 r19 源码未声明许可证，本仓库沿用其状态，转载或二次分发前请先联系原作者与改版作者。

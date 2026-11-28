# 架构

> 仓库代码已更新至 r22，请前往 r22 仓库查看：[tomato-loan/WZM-4.5.2-Offline-r22](https://github.com/tomato-loan/WZM-4.5.2-Offline-r22)。这里的 r21 代码保留做参考，不再更新。

## 安装包组成

```
WZM_4.5.2_r21.apk
  原版 4.5.2 游戏（7723 底包，与 r19 字节一致）
  lib/arm64-v8a/libgadget.so            Frida Gadget
  lib/arm64-v8a/libgadget.script.so     加载器 + 内置 agent（tools/pack.py 生成）
```

游戏启动约 25 秒后 Gadget 以 QuickJS 运行 `libgadget.script.so`。加载器决定执行哪一份 agent：

1. `files/wzm_agent_override.js`：开发调试用，存在即优先。
2. `files/wzm_hot/agent.js`：热更新脚本，build 大于内置且文件完整时使用。
3. 内置 agent：其余情况，或热更新脚本执行抛错时回落。

## agent 模块

`agent/modules.txt` 定义拼接顺序，所有模块运行在同一个 IIFE 作用域内，合包只做文本拼接，不经过打包器。

| 模块 | 职责 |
|---|---|
| `vendor/` | frida-java-bridge 与 buffer/base64 shim，第三方代码，未改动 |
| `native_boot.js` | 校验 libgame 指纹与函数序言，安装原生启动钩子 |
| `fence_embedded.js` | 在线检查（fence）的本地应答 |
| `mac_port/stage.js` `nearhook.js` `caves.js` | 远跳挂钩，兼容无法在代码附近分配内存的设备 |
| `mac_port/mac_sources.js` | 内嵌的 Lua 与 JS 片段（由 r19 bridge 生成） |
| `mac_port/pipeline.js` | 菜单到对局的流程：本地主机、人机、配装保存与恢复 |
| `mac_port/gfx_live.js` | 直接写引擎 Dvar 的画质设置 |
| `mac_port/camera3p.js` | 第三人称视角 |
| `entry/config.js` | 版本号、通道、包名、路径 |
| `entry/guards.js` | 配装页闪退、二次开局、错误弹窗等保护 |
| `entry/state.js` | 设置、运行状态、日志导出、调试控制台 |
| `entry/platform.js` | Java 线程、HTTP、帧率、日志打包上传 |
| `entry/hot_update.js` | 检查 manifest、下载、sha256 校验、崩溃计数 |
| `entry/actions.js` | 退出、重启、清缓存等面板动作 |
| `entry/ui_kit.js` | 文字翻译（texts.txt）、颜色、尺寸、基础控件 |
| `entry/panel.js` | 悬浮球与四页面板 |
| `entry/gamepad.js` | 手柄设备检测与可选的输入接管 |
| `entry/boot.js` | 启动状态机、卡住检测、DNS 记录、cdni 残留清理、RPC 导出 |

## 启动状态机

```
WAIT_ENGINE → WAIT_LUI_FRAME → … → MAINMENU_FENCE_READY → IN_MATCH_NATIVE_LUI_FRAME
```

`stallWatchdog()` 在每个阶段计时：首次启动（解压数据包）等待 180 秒，其余 90 秒。超时后记录各线程调用栈、上传日志，并最多自动重开一次。

## 服务器交互

| 请求 | 用途 | 时机 |
|---|---|---|
| `GET /hot/manifest.json` | 热更新检查 | Java 界面就绪后 15 秒，大厅内每 30 秒，打开面板时 |
| `GET /hot/agent-<号>.js` | 下载新脚本 | manifest 的 build 更大时 |
| `GET /texts.txt` | 面板文字 | 每次启动后台更新，下次启动生效 |
| `GET /icon.txt` | 悬浮球图标 | 启动后，约 20 秒内换上 |
| `GET /pack.txt` | 启动页参数 | 启动页 |
| `POST /api/log.php` | 日志上传 | 卡住、闪退后下次启动，或手动上传 |

所有请求都不是对局所必需，服务器不可用时脚本使用上一次缓存的内容。

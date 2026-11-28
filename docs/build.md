# 构建

> 仓库代码已更新至 r22，请前往 r22 仓库查看：[tomato-loan/WZM-4.5.2-Offline-r22](https://github.com/tomato-loan/WZM-4.5.2-Offline-r22)。这里的 r21 代码保留做参考，不再更新。

## 环境

Python 3.8+、Node.js 18+（仅用于语法检查），打 APK 另需 zip、zipalign、apksigner 与 Java 17。

## 合包

```bash
export WZM_LOG_TOKEN=xxxx
python3 tools/bundle.py <build> [--site https://你的域名] [--version r21] [-o out.js]
node --check dist/agent-<build>.js
```

`bundle.py` 按 `agent/modules.txt` 拼接源码，并替换三处：`var BUILD`、`var VERSION`、站点地址与日志 token。没有 token 时拒绝输出，避免把占位符发到线上。

## 生成 libgadget.script.so

```bash
python3 tools/pack.py pack dist/agent-2516.js loader/loader.js libgadget.script.so 2516 prod
python3 tools/pack.py unpack libgadget.script.so check.js    # 反向取出 agent 核对
```

第四个参数是内置版本号，热更新只会下载比它大的脚本。第五个参数 `prod` 或 `test`，决定热更新目录（`wzm_hot` / `wzm_hot_test`）与读取的 manifest。

## 重签 APK

```bash
BASE_APK=/path/base_7723_r19.apk \
KEYSTORE=/path/k.jks KS_PASS_FILE=/path/.kspass KS_ALIAS=wzm \
BUILD_TOOLS=$ANDROID_HOME/build-tools/35.0.0 \
bash tools/build_apk.sh libgadget.script.so out.apk
```

脚本只替换 `lib/arm64-v8a/libgadget.script.so`，删除旧签名后以 16 KB 对齐并用 v2 + v3 重签，不加 v1。

注意：

- 签名必须与玩家已安装的版本一致，否则无法覆盖安装。
- `libgame.so` 中的偏移只对 4.5.2（22729281）有效，不要更换底包。
- r21 正式线已不再重打 APK，日常改动全部通过热更新下发。

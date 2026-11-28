# 测试

> 仓库代码已更新至 r22，请前往 r22 仓库查看：[tomato-loan/WZM-4.5.2-Offline-r22](https://github.com/tomato-loan/WZM-4.5.2-Offline-r22)。这里的 r21 代码保留做参考，不再更新。

```bash
bash tests/run.sh
```

| 测试 | 内容 |
|---|---|
| bundle + syntax | 模块齐全且不重复；合包后版本号、站点、token 均已替换；`node --check` 通过；没有 token 时拒绝合包 |
| agent load smoke | 在 Node 中以桩对象替代全部 Frida 全局，完整执行合包结果的顶层代码与首批定时器，捕获加载期错误 |
| loader | 模拟 Frida 的 File/Script，覆盖内置、热更新、旧版本忽略、连续 3 次失败标坏、热更新抛错回落、文件截断、meta 损坏、override 八种情况 |
| pack roundtrip | 打包后头部长度正确，解包结果与原文一致，正式/测试通道目录正确 |
| publish_hot | 正常发布与 sha256；同号、降号、BUILD 不符、残留占位符四种拒绝；测试通道不影响正式 manifest |
| texts.txt | 每行格式正确、键不重复、译文中的占位符都存在于原文 |
| site files | HTML 标签闭合、id 不重复、引用的图片与字体都存在、不含 3.10 内容 |
| log.php | 需要 PHP 8：方法、token、空包、损坏 gzip、超大包、正常上传、同设备复用目录、info 与总表 |
| shell syntax | `bash -n` 检查全部脚本 |
| no secrets | 不含硬编码 token、密码、服务器 IP、私钥、APK、签名文件 |

缺少 PHP 8 时 log.php 一项显示 skip，其余照常运行。

agent 的游戏内行为无法脱离真机测试。真机验证的方法是发测试通道，在测试包中进大厅、开局、退出，然后在工具页上传日志，对照日志中的 `agent loaded`、`boot` 与 `restored` 等记录判断。

# 热更新

> 仓库代码已更新至 r22，请前往 r22 仓库查看：[tomato-loan/WZM-4.5.2-Offline-r22](https://github.com/tomato-loan/WZM-4.5.2-Offline-r22)。这里的 r21 代码保留做参考，不再更新。

## 规则

- 手机只下载 build 大于当前的脚本，不会降级。
- 下载完成并通过 sha256 校验后保存到 `files/wzm_hot/`，下次启动生效。
- 正式通道 `hot/`，测试通道 `hot/test/`，两者的版本号段分开（正式 25xx，测试 90xx）。
- 测试通道只对测试包生效，测试包与正式包同签名，可以互相覆盖安装。

## 发布

```bash
python3 tools/bundle.py 2517
SITE_ROOT=/www/wwwroot/你的站点 bash tools/publish_hot.sh dist/agent-2517.js 2517 test   # 先测试
SITE_ROOT=/www/wwwroot/你的站点 bash tools/publish_hot.sh dist/agent-2517.js 2517 prod   # 再正式
```

`publish_hot.sh` 会检查：版本号为数字、文件内 BUILD 与参数一致、没有残留占位符、版本号大于线上。通过后写入 `agent-<号>.js` 并原子替换 `manifest.json`。

也可以修改站点根目录 `version.txt` 的「脚本版本」，由 `auto_publish.sh` 自动完成合包与发布。

## 核对

```bash
curl --resolve 域名:443:127.0.0.1 https://域名/hot/manifest.json
curl --resolve 域名:443:127.0.0.1 -s https://域名/hot/agent-2517.js | sha256sum
```

## 回退

由于不降级，回退的做法是用旧代码换一个更大的号重新发布。例如 2517 有问题，回到 2516 的代码：检出 2516 对应的提交，以 2518 合包发布。

## 建议的流程

1. 新改动先发测试通道，在测试机上验证并查看上传的日志。
2. 确认无误后以下一个正式号发布。
3. 每次发布记录版本号、改动和 sha256，方便按日志定位版本。

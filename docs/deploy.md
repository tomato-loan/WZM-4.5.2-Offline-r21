# 云服务器部署教程

> 仓库代码已更新至 r22，请前往 r22 仓库查看：[tomato-loan/WZM-4.5.2-Offline-r22](https://github.com/tomato-loan/WZM-4.5.2-Offline-r22)。这里的 r21 代码保留做参考，不再更新。

服务器在离线版里只承担四件事：官网与安装包下载入口、热更新分发、面板文字与启动页配置下发、玩家日志接收。对局本身完全在手机上运行，服务器宕机不影响已安装的玩家进入游戏。

本文以宝塔面板为主线，另附纯 nginx 的做法。第 1 节是本项目线上服务器的实际配置，可作为选型参考。

## 1. 参考配置

以下为 wzm.tomato.loan 当前使用的服务器，2026 年 11 月数据。

| 项 | 配置 |
|---|---|
| 系统 | CentOS Stream 9，内核 5.14 |
| CPU / 内存 | 8 核 / 7.5 GB |
| 磁盘 | 50 GB SSD |
| 面板 | 宝塔面板 13.0 |
| Web | nginx 1.30，启用 HTTP/2、HTTP/3（QUIC） |
| PHP | 8.2（站点）；日志接口要求 PHP 8.0 以上 |
| Python | 3.9 |
| Node.js | 26（仅用于 `node --check` 与测试） |
| Java | OpenJDK 17（apksigner 依赖） |
| Android 构建工具 | build-tools（android-15）中的 zipalign、apksigner |
| 证书 | Let's Encrypt，宝塔自动续期 |

按日志统计，累计约 2000 台设备接入过这台服务器，主要压力在磁盘而不是 CPU：玩家日志每周增长数百 MB，单个安装包约 1.9 GB。最低可用配置为 2 核 2 GB、40 GB 磁盘；如果要在服务器上打包 APK，建议磁盘可用空间不少于 10 GB。

站点目录结构（线上）：

```
/www/wwwroot/wzm.tomato.loan/
  index.html  texts.txt  version.txt  pack.txt  icon.txt  download.txt
  about/  assets/          官网与面板图片
  api/log.php              日志接口
  hot/                     正式通道 manifest.json + agent-<号>.js
  hot/test/                测试通道
  data/logs/               玩家日志（nginx 禁止外部访问）
```

## 2. 准备服务器

1. 购买云服务器，系统选 CentOS Stream 9、Rocky Linux 9 或 Debian 12 均可。安全组放行 22、80、443，HTTP/3 需额外放行 UDP 443。
2. 域名解析：添加 A 记录指向服务器公网 IP。
3. 登录后先修改 root 密码，建议改为密钥登录并关闭密码登录。
4. 安装宝塔面板（按官网当前安装命令执行），在软件商店安装 nginx 与 PHP 8.2。
5. 安装构建依赖：

```bash
dnf install -y git python3 nodejs java-17-openjdk-headless zip unzip   # Debian 用 apt
```

Android build-tools 可从 Android 官方下载命令行工具后用 `sdkmanager "build-tools;35.0.0"` 安装，只需要其中的 `zipalign` 与 `apksigner`。只发热更新、不打 APK 的服务器可以不装 Java 与 build-tools。

## 3. 部署站点

1. 宝塔「网站」→「添加站点」，填写域名，PHP 版本选 8.2，根目录如 `/www/wwwroot/wzm.example.com`。
2. 「SSL」→ Let's Encrypt 申请证书，开启「强制 HTTPS」。
3. 拉取仓库并复制站点文件：

```bash
git clone https://github.com/tomato-loan/WZM-4.5.2-Offline-r21.git /opt/wzm
SITE=/www/wwwroot/wzm.example.com
cp -r /opt/wzm/server/site/. $SITE/
mkdir -p $SITE/api $SITE/hot/test $SITE/data/logs
cp /opt/wzm/server/api/log.php $SITE/api/
chown -R www:www $SITE
chmod 750 $SITE/data
```

4. 修改 `pack.txt` 和 `download.txt` 里的下载地址，修改 `index.html` 中的站点名称与作者信息。

## 4. 日志接口

生成一个随机 token，服务器和脚本必须使用同一个值：

```bash
openssl rand -hex 16
cp /opt/wzm/server/api/config.example.php $SITE/api/config.php
# 编辑 config.php，把 change-me 换成上面生成的值
chown www:www $SITE/api/config.php && chmod 640 $SITE/api/config.php
```

接口限制：单份日志 3 MB，同一设备每天最多 300 份，只接受 POST 并校验 `X-WZM-Token`。日志按设备分目录保存在 `data/logs/<机型>_<设备ID>/`，`index.txt` 为总表。

## 5. nginx 规则

宝塔：站点设置 → 配置文件，在 `include .../extension/<域名>/*.conf;` 已存在的前提下，把规则放进扩展目录：

```bash
mkdir -p /www/server/panel/vhost/nginx/extension/wzm.example.com
cp /opt/wzm/server/nginx/wzm.conf /www/server/panel/vhost/nginx/extension/wzm.example.com/
nginx -t && nginx -s reload
```

规则作用：`data/`、`docs/`、`source/` 与 `api/config.php` 一律 404；`hot/` 禁止缓存并禁止执行 PHP。

纯 nginx 环境参考 `server/nginx/site.conf.example`，把 `wzm.conf` 放到 `/etc/nginx/snippets/` 后 include。

注意：宝塔默认对 `.gif` 等静态资源关闭访问日志。启动页的上报依赖访问日志里的 404 记录，不要在站点里放同名的 `report.gif`。

## 6. 发布第一个热更新

```bash
cd /opt/wzm
export WZM_LOG_TOKEN=上面生成的 token
python3 tools/bundle.py 2516 --site https://wzm.example.com
SITE_ROOT=$SITE bash tools/publish_hot.sh dist/agent-2516.js 2516 prod
curl -s https://wzm.example.com/hot/manifest.json
```

返回的 `sha256` 与 `sha256sum dist/agent-2516.js` 一致即发布成功。手机内置脚本的版本号低于 manifest 时，会在启动后约一分钟内下载，下次启动生效。

自建站点时，安装包内置脚本的 `SITE` 必须指向你的域名，否则手机只会访问原站点。这一项只能通过重新打包 APK 修改，见 [build.md](build.md)。

## 7. 自动发布

`version.txt` 里的「脚本版本」改大后，cron 每分钟检查一次并自动合包发布：

```bash
crontab -e
* * * * * SITE_ROOT=/www/wwwroot/wzm.example.com WZM_REPO=/opt/wzm WZM_LOG_TOKEN=xxxx /bin/bash /opt/wzm/tools/auto_publish.sh
```

宝塔用户也可以在「计划任务」里添加 Shell 脚本，周期选每分钟。发布记录写在 `/var/log/wzm_publish.log`。

## 8. 安全与防护

本项目线上的宝塔 WAF 设置，供参考：

| 规则 | 设置 |
|---|---|
| CC 防御 | 60 秒内 120 次请求，封禁 2 小时 |
| 恶意请求 | 120 秒内 20 次，封禁 24 小时 |
| 地区限制 | 仅允许中国大陆访问 |

地区限制会导致使用海外加速器的玩家拉不到热更新，按玩家分布自行取舍。运维时尽量在服务器本机访问站点，避免触发 CC 规则：

```bash
curl --resolve wzm.example.com:443:127.0.0.1 https://wzm.example.com/hot/manifest.json
```

其他建议：

- root 密码、日志 token、签名密码不要写进仓库、文档或聊天记录。
- `k.jks` 签名文件单独离线备份。签名丢失后玩家无法覆盖安装，只能卸载重装并重新导入数据。
- 定期清理 MySQL binlog 与旧日志；复制安装包时用硬链接，避免重复占用磁盘。

## 9. 排查

| 现象 | 检查 |
|---|---|
| 手机收不到热更新 | `curl --resolve` 取 manifest，确认 build 比手机上的大；查访问日志是否有 `/hot/manifest.json` 请求 |
| 日志上传 403 | 脚本与 `config.php` 的 token 不一致，重新合包 |
| 日志上传 413 | 日志超过 3 MB，或 nginx `client_max_body_size` 过小 |
| 面板文字没变 | `texts.txt` 下次启动生效；检查是否被 CDN 缓存 |
| 发布脚本报 build 必须更大 | 版本号只增不减，换一个更大的号 |

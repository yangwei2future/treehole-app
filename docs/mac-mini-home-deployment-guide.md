# Treehole App：Mac mini 家庭服务器部署与分发手册

> 适用对象：项目维护者和小范围 Android 内测人员  
> 适用项目：`treehole-app`  
> 目标：使用家中的 Mac mini 承载 API、PostgreSQL、Redis 和用户上传文件，通过公网域名供安装包访问。

## 1. 先看结论

推荐使用下面的结构：

```mermaid
flowchart LR
    A["Android App"] -->|"HTTPS 443"| B["api.example.com"]
    B --> C["家庭公网 IP / 路由器"]
    C -->|"端口转发 80、443"| D["Mac mini / Caddy"]
    D -->|"127.0.0.1:3001"| E["Treehole Node.js API"]
    E --> F["PostgreSQL / 127.0.0.1:5432"]
    E --> G["Redis / 127.0.0.1:6379"]
    E --> H["头像、聊天图片、删除账本"]
```

必须遵守以下边界：

- App 中写域名，不写家庭公网 IP。
- 公网只开放 TCP `80` 和 `443`；PostgreSQL、Redis、Node.js 的端口都不直接开放。
- 数据库迁移始终使用后端实际运行的数据库账号执行，避免表权限不一致。
- 发给同学的是正式签名的独立 APK，不能使用需要 Metro 的 development client。
- 当前项目仍有真实短信、内容审核、监控和生产删除账本等上线缺口。在这些能力补齐前，只适合受控内测，不适合公开传播。

> **当前公网阻断条件：** 阿里云短信尚未接入、开发验证码仍会返回客户端时，不得把 API 裸露到公网。此阶段只能在家庭局域网或 Tailscale 等私有网络内测试。即使 APK 只发给熟人，公开域名仍可能被其他人发现并利用开发验证码冒用手机号。

## 2. 需要准备的东西

### 2.1 硬件和账号

- 一台长期通电的 Mac mini，建议有线连接路由器。
- 可控制 DNS 解析的域名，例如 `example.com`。
- 一个 API 子域名，例如 `api.example.com`。
- 路由器管理员权限。
- Mac mini 的管理员账号。
- Git 仓库访问权限。
- Expo/EAS 账号，用于生成签名 APK。

### 2.2 推荐最低资源

- 内存：8 GB 以上。
- 可用磁盘：至少 30 GB；如果聊天图片增长较快，应预留更多空间。
- 外置硬盘或另一台设备，用于数据库和上传文件备份。
- UPS 非必需，但可以降低突然断电导致的服务中断风险。

## 3. 部署前网络检查

### 3.1 给 Mac mini 固定局域网地址

优先在路由器的 DHCP 静态租约中，把 Mac mini 的 MAC 地址固定到一个局域网 IP，例如：

```text
192.168.1.20
```

不要只在 macOS 中随意填写静态 IP，否则可能与路由器分配给其他设备的地址冲突。

验收：重启 Mac mini 后，在终端执行：

```bash
ipconfig getifaddr en0
```

有线网卡应仍显示预期地址。不同机型的接口名可能不是 `en0`，可先执行 `networksetup -listallhardwareports` 确认。

### 3.2 判断是否有真正的公网入口

1. 在路由器管理页记录 WAN IPv4 地址。
2. 在 Mac mini 上执行：

   ```bash
   curl -4 https://icanhazip.com
   ```

3. 比较两个地址。

如果路由器 WAN 地址属于以下网段，通常表示处于运营商 CGNAT 后面，普通端口转发无法从公网访问：

```text
10.0.0.0/8
100.64.0.0/10
172.16.0.0/12
192.168.0.0/16
```

此时可选择：

- 向运营商申请公网 IPv4。
- 使用可入站访问的 IPv6，并确认同学网络也支持 IPv6。
- 使用受信任的公网隧道服务。
- 改用云服务器。

### 3.3 配置域名

在 DNS 服务商处添加：

```text
类型：A
主机记录：api
值：家庭公网 IPv4
TTL：300
```

如果家庭公网 IP 会变化，应在路由器或 Mac mini 上配置 DDNS，让 `api.example.com` 自动更新，而不是重新构建 App。

验收：

```bash
dig +short api.example.com
```

结果应与当前家庭公网 IP 一致。

## 4. 初始化 Mac mini

### 4.1 系统设置

在 macOS 中完成：

- 关闭自动睡眠，允许显示器单独关闭。
- 开启“断电后自动启动”。
- 开启自动安装重要安全更新。
- 如需远程维护，开启“远程登录”，并优先使用 SSH 密钥，关闭弱密码。
- 不要把日常管理员账号密码提供给其他人。

### 4.2 安装命令行工具和 Homebrew

```bash
xcode-select --install
```

按 [Homebrew 官方安装说明](https://brew.sh/) 安装后执行：

```bash
brew update
brew install git node@22 caddy libpq
node --version
npm --version
caddy version
```

项目要求 Node.js `>=22.13`，建议使用当前仍受安全更新支持的 Node 22 LTS 最新补丁版本。

### 4.3 安装 Docker Desktop

按照 [Docker Desktop for Mac 官方说明](https://docs.docker.com/desktop/setup/install/mac-install/) 安装，并在设置中开启登录时启动 Docker Desktop。

Docker Desktop 是“用户登录后启动”，不是无人登录时运行的系统服务。本手册首期运行模型是：Mac 重启后，由专用部署用户登录，随后 Docker、数据库、Redis 和 API 自动恢复。若要求来电后无人值守恢复，应改用可作为系统守护进程运行的容器运行时，或原生安装 PostgreSQL/Redis；不能只把 API 改成 LaunchDaemon。

验收：

```bash
docker version
docker compose version
```

## 5. 获取项目

以下示例把代码放在专用目录：

```bash
sudo mkdir -p /opt/treehole
sudo chown "$USER":staff /opt/treehole
git clone <你的仓库地址> /opt/treehole/app
cd /opt/treehole/app
npm ci
```

记录当前版本，便于回退：

```bash
git rev-parse HEAD
```

## 6. 配置 PostgreSQL 和 Redis

仓库中的 `compose.yaml` 目前适合本地开发：数据库密码固定，Redis 不持久化，也没有自动重启策略。家庭服务器首次部署前，应创建仅保存在 Mac mini 上的覆盖文件。

### 6.1 创建基础设施环境文件

```bash
mkdir -p /opt/treehole/secrets
chmod 700 /opt/treehole/secrets
openssl rand -hex 32
```

为避免 URL 保留字符破坏 `DATABASE_URL`，数据库密码使用上面生成的十六进制值，并写入仓库外的 `/opt/treehole/secrets/infrastructure.env`：

```dotenv
POSTGRES_PASSWORD=<替换为随机密码>
```

限制权限：

```bash
chmod 600 /opt/treehole/secrets/infrastructure.env
```

密钥文件放在仓库外，且不得提交到 Git、聊天工具或文档中。

### 6.2 创建 Compose 覆盖文件

新建 `compose.home.yaml`：

```yaml
services:
  postgres:
    restart: unless-stopped
    environment:
      POSTGRES_DB: treehole_demo
      POSTGRES_USER: treehole
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}

  redis:
    restart: unless-stopped
    command: ["redis-server", "--appendonly", "yes", "--appendfsync", "everysec"]
    volumes:
      - treehole_redis_data:/data

volumes:
  treehole_redis_data:
```

注意：PostgreSQL 密码只在数据库卷第一次初始化时生效。不要在已有数据卷上直接修改该值，否则后端会无法连接。

### 6.3 启动基础设施

```bash
docker compose \
  --env-file /opt/treehole/secrets/infrastructure.env \
  -f compose.yaml \
  -f compose.home.yaml \
  up -d postgres redis
```

验收：

```bash
docker compose -f compose.yaml -f compose.home.yaml ps
docker compose -f compose.yaml -f compose.home.yaml exec postgres \
  pg_isready -U treehole -d treehole_demo
docker compose -f compose.yaml -f compose.home.yaml exec redis redis-cli ping
```

预期结果分别为 `healthy`、`accepting connections` 和 `PONG`。

确认数据库和 Redis 没有监听公网网卡：

```bash
lsof -nP -iTCP:5432 -sTCP:LISTEN
lsof -nP -iTCP:6379 -sTCP:LISTEN
```

地址必须是 `127.0.0.1`，不能是 `*` 或 Mac mini 的局域网 IP。

## 7. 配置后端

### 7.1 创建后端环境文件

为每一项生成独立密钥，不要重复使用。逐条运行并保存到密码管理器：

```bash
printf 'JWT_SECRET='; openssl rand -hex 48
printf 'PHONE_HMAC_KEY='; openssl rand -hex 48
printf 'PHONE_ENCRYPTION_KEY='; openssl rand -hex 48
printf 'REFRESH_RESPONSE_KEY='; openssl rand -hex 48
printf 'OTP_HMAC_KEY='; openssl rand -hex 48
printf 'ADMIN_TOKEN='; openssl rand -hex 48
printf 'DELETION_LEDGER_SIGNING_KEY='; openssl rand -hex 48
```

创建仓库外的 `/opt/treehole/secrets/backend.env`：

```dotenv
NODE_ENV=development
HOST=127.0.0.1
PORT=3001
DATABASE_URL=postgres://treehole:<数据库密码>@127.0.0.1:5432/treehole_demo
REDIS_URL=redis://127.0.0.1:6379
JWT_SECRET=<至少32字符的独立随机密钥>
PHONE_HMAC_KEY=<独立随机密钥>
PHONE_ENCRYPTION_KEY=<独立随机密钥>
REFRESH_RESPONSE_KEY=<独立随机密钥>
OTP_HMAC_KEY=<独立随机密钥>
ALLOWED_ORIGINS=https://api.example.com
AGREEMENT_VERSION=2026-08-04
TRUST_PROXY=true
DEMO_MODE=true
SMS_GATEWAY=development
ADMIN_TOKEN=<独立随机管理员令牌>
AVATAR_STORAGE_DIR=/opt/treehole/data/avatars
MESSAGE_IMAGE_STORAGE_DIR=/opt/treehole/data/messages
DELETION_LEDGER_MODE=local
DELETION_LEDGER_FILE=/opt/treehole/data/deletion-ledger.jsonl
DELETION_LEDGER_SIGNING_KEY=<独立随机密钥>
```

然后执行：

```bash
mkdir -p /opt/treehole/data/avatars /opt/treehole/data/messages
chmod 600 /opt/treehole/secrets/backend.env
```

重要说明：

- 上述配置只能用于局域网或私有 VPN 内的开发内测，因为开发验证码会返回给客户端。
- 在真实短信网关完成前，不执行第 9.1 节的公网端口转发，也不向公网 DNS 发布可达地址。
- 当前代码在 `NODE_ENV=production` 下要求阿里云短信网关和独立删除账本；这些适配器完成前，不应假装生产环境已经就绪。
- 一旦启用正式账号，不能随意更换 JWT、手机号加密和 HMAC 密钥，否则会导致会话失效或手机号无法匹配。密钥必须纳入离线备份。

### 7.2 执行数据库迁移

必须使用 `backend.env` 中的 `DATABASE_URL`，确保迁移创建的表归后端数据库账号所有：

```bash
cd /opt/treehole/app
set -a
source /opt/treehole/secrets/backend.env
set +a
npm run db:migrate
```

不要使用 macOS 当前用户直接运行 `psql treehole_demo` 创建业务表。这会造成表属于另一个数据库角色，后端随后出现 `permission denied` 和消息加载失败。

不要在包含真实用户数据的数据库上运行：

```bash
npm run db:reset
```

### 7.3 首次启动和验收

```bash
set -a
source /opt/treehole/secrets/backend.env
set +a
npm run server
```

另开终端执行：

```bash
curl -fsS http://127.0.0.1:3001/health
curl -fsS http://127.0.0.1:3001/ready
```

两个接口都成功后，用 `Ctrl+C` 停止前台服务，再配置自启动。

## 8. 配置后端开机自启动

创建日志目录：

```bash
mkdir -p /opt/treehole/logs
```

创建 `~/Library/LaunchAgents/com.wuzhishan.treehole-api.plist`，把 `YOUR_MAC_USER` 替换成 Mac mini 登录用户名：

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.wuzhishan.treehole-api</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/zsh</string>
    <string>-lc</string>
    <string>set -a; source /opt/treehole/secrets/backend.env; set +a; exec /opt/homebrew/opt/node@22/bin/node /opt/treehole/app/server/src/server.js</string>
  </array>
  <key>WorkingDirectory</key>
  <string>/opt/treehole/app</string>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>/opt/treehole/logs/api.log</string>
  <key>StandardErrorPath</key>
  <string>/opt/treehole/logs/api-error.log</string>
</dict>
</plist>
```

Intel Mac 的 Homebrew Node 路径通常在 `/usr/local/opt/node@22/bin/node`。先执行以下命令确认实际路径：

```bash
brew --prefix node@22
```

加载服务：

```bash
plutil -lint ~/Library/LaunchAgents/com.wuzhishan.treehole-api.plist
launchctl bootstrap "gui/$(id -u)" ~/Library/LaunchAgents/com.wuzhishan.treehole-api.plist
launchctl kickstart -k "gui/$(id -u)/com.wuzhishan.treehole-api"
```

查看状态和日志：

```bash
launchctl print "gui/$(id -u)/com.wuzhishan.treehole-api"
tail -f /opt/treehole/logs/api-error.log
```

此 LaunchAgent 同样要求专用部署用户已经登录。不要只把它改成 LaunchDaemon：Docker Desktop 仍依赖用户登录，API 会因为 PostgreSQL 和 Redis 尚未启动而失败。

## 9. 配置 Caddy 和 HTTPS

Caddy 可以为有效公网域名自动申请和续期证书，并把请求反向代理到本机 API。参考 [Caddy Automatic HTTPS](https://caddyserver.com/docs/automatic-https) 和 [reverse_proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)。

创建 `/opt/homebrew/etc/Caddyfile`；Intel Mac 常见路径为 `/usr/local/etc/Caddyfile`：

```caddyfile
api.example.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3001

    log {
        output file /opt/treehole/logs/caddy-access.log
        format json
    }
}
```

校验并启动：

```bash
caddy validate --config "$(brew --prefix)/etc/Caddyfile"
sudo brew services start caddy
sudo brew services list
```

这里使用 `sudo`，让 Homebrew 把 Caddy 注册为系统级服务并监听 80/443。首次执行前确认 Caddyfile和日志目录可读写。若不希望 Caddy 以系统服务运行，可让 Caddy 监听非特权高端口，再由路由器把公网 80/443 映射到这些端口。

### 9.1 路由器端口转发

**只有真实短信网关等正式阻断项完成后，才添加以下规则。** 同时关闭路由器 UPnP 和公网管理入口，并只在 macOS 防火墙中允许 Caddy 入站。

添加两条 TCP 规则：

| 公网端口 | Mac mini 地址 | 内部端口 | 用途 |
|---:|---|---:|---|
| 80 | `192.168.1.20` | 80 | HTTPS 跳转和证书验证 |
| 443 | `192.168.1.20` | 443 | App API 和 WebSocket |

不要转发 `3001`、`5432`、`6379`、SSH `22`。

### 9.2 外网验收

关闭手机 Wi-Fi，使用蜂窝网络执行或访问：

```bash
curl -fsS https://api.example.com/health
curl -fsS https://api.example.com/ready
```

还应确认：

- `http://api.example.com/health` 自动跳转到 HTTPS。
- 浏览器证书有效，域名匹配。
- 家庭 Wi-Fi 和蜂窝网络均能登录、打开消息和发送消息。
- WebSocket 消息能实时到达，而不是只有重新进入页面后才出现。
- 如果 DNS 发布了 AAAA 记录，必须同时验证公网 IPv6；否则删除错误的 AAAA，避免部分手机优先走不可达的 IPv6。
- 如果蜂窝网络正常、家庭 Wi-Fi 访问域名失败，检查路由器是否支持 NAT loopback；不支持时配置局域网 DNS，把域名解析到 Mac mini 的局域网地址。

## 10. 构建可分享的 Android APK

项目当前 `development` 构建是 development client，需要 Metro，不适合发给同学；`production` 默认通常生成 AAB，也不能直接点击安装。建议在 `eas.json` 增加独立的内测配置：

```json
{
  "build": {
    "internal": {
      "distribution": "internal",
      "autoIncrement": true,
      "android": {
        "buildType": "apk"
      },
      "env": {
        "EXPO_PUBLIC_API_URL": "https://api.example.com/api"
      }
    }
  }
}
```

构建：

```bash
npm ci
npx expo install --check
npx expo-doctor
npx eas-cli build --platform android --profile internal
```

Expo 的 [Internal distribution](https://docs.expo.dev/build/internal-distribution/) 会生成可分享的安装链接；Android 内测必须生成 APK。该链接属于“持链接者可下载”，不等于成员身份控制，不要发到公开渠道。

发布前检查：

- API 地址必须是 `https://api.example.com/api`，不能是 `127.0.0.1`、`localhost` 或局域网 IP。
- 包名保持 `com.wuzhishan.treehole`。
- 后续版本必须使用同一 Android 签名证书，否则不能覆盖安装。
- 安全保存 EAS 凭据；不要把签名私钥提交进仓库。
- `app.json` 引用了 `google-services.json`；构建前确认该文件和 FCM/EAS 推送凭据已正确配置。它不应包含后端数据库、JWT 或短信密钥。

### 10.1 同学如何安装

Android 8 及以上需要针对下载 APK 的浏览器或文件管理器开启“允许安装未知应用”。Android 官方也允许通过网站、邮件或私有服务器分发已签名 APK，详见 [Alternative distribution](https://developer.android.com/distribute/marketing-tools/alternative-distribution)。

建议只发送：

- EAS 内部分发链接，或你自己的 HTTPS 下载页。
- 版本号、发布日期和 SHA-256 摘要。
- 简短的更新说明。

计算文件摘要：

```bash
shasum -a 256 treehole-app-v1.0.0.apk
```

不要通过多个不受控群聊长期传播旧 APK。

## 11. 日常发布流程

### 11.1 更新后端

```bash
cd /opt/treehole/app
git fetch origin
git status --short
git pull --ff-only
npm ci
npm test -- --runInBand
TEST_DATABASE_URL='<独立测试数据库连接串>' npm run test:server
# 完整测试通过后再进入维护窗口
set -a
source /opt/treehole/secrets/backend.env
set +a
"$(brew --prefix libpq)/bin/pg_dump" --format=custom --no-owner --file="/opt/treehole/backups/pre-release-$(date +%F-%H%M).dump" "$DATABASE_URL"
npm run db:migrate
launchctl kickstart -k "gui/$(id -u)/com.wuzhishan.treehole-api"
curl -fsS http://127.0.0.1:3001/ready
curl -fsS https://api.example.com/ready
```

如果工作区存在未提交修改，停止更新，先确认这些修改的归属，不要使用 `git reset --hard`。

### 11.2 更新 App

只有以下变化通常需要重新发 APK：

- 客户端页面或逻辑改变。
- 原生依赖、权限、图标或通知配置改变。
- 编译进安装包的 `EXPO_PUBLIC_API_URL` 改变。

单纯更新后端、数据库或域名对应的 IP，不需要重新发 APK。

### 11.3 回退

发布前记录旧提交 ID。出现问题时：

```bash
cd /opt/treehole/app
git switch --detach <上一个稳定提交ID>
npm ci
launchctl kickstart -k "gui/$(id -u)/com.wuzhishan.treehole-api"
```

数据库迁移不应直接倒退或删除表。只有新迁移明确向后兼容时，才允许只回退代码；若不兼容，应把发布前备份恢复到独立数据库，验证后再切换 `DATABASE_URL`。

## 12. 备份与恢复

至少备份三类数据：

1. PostgreSQL。
2. `/opt/treehole/data/avatars` 和 `/opt/treehole/data/messages`。
3. `/opt/treehole/secrets/backend.env`、数据库密码、EAS 签名凭据和删除账本；密钥备份必须加密保存。

### 12.1 手工备份

```bash
mkdir -p /opt/treehole/backups
set -a
source /opt/treehole/secrets/backend.env
set +a
"$(brew --prefix libpq)/bin/pg_dump" --format=custom --no-owner --file="/opt/treehole/backups/treehole-$(date +%F-%H%M).dump" "$DATABASE_URL"
tar -czf "/opt/treehole/backups/uploads-$(date +%F-%H%M).tar.gz" -C /opt/treehole/data avatars messages deletion-ledger.jsonl
```

若 `deletion-ledger.jsonl` 尚未生成，应先从 `tar` 参数中移除它，避免一个缺失文件导致整次上传备份失败。正式开放前应把这些命令放入带 `set -euo pipefail` 的定时脚本，先写临时文件、校验成功后再原子改名，并配置保留周期、异机复制和失败告警。

备份完成后复制到另一块磁盘或另一台机器。同一台 Mac mini 上的副本不能防止硬盘损坏、失窃或整机故障。

### 12.2 恢复演练

至少每月在单独数据库中验证一次：

```bash
cd /opt/treehole/app
docker compose \
  --env-file /opt/treehole/secrets/infrastructure.env \
  -f compose.yaml -f compose.home.yaml \
  exec -T postgres createdb -U treehole treehole_restore_test
docker compose \
  --env-file /opt/treehole/secrets/infrastructure.env \
  -f compose.yaml -f compose.home.yaml \
  exec -T postgres pg_restore -U treehole -d treehole_restore_test --clean --if-exists < /opt/treehole/backups/treehole-YYYY-MM-DD-HHMM.dump
```

确认 `schema_migrations`、用户、会话、消息、金币和头像引用能够查询后，再通过容器内的 `dropdb -U treehole treehole_restore_test` 删除恢复测试库。不要等到故障发生时第一次尝试恢复。

## 13. 监控和日常检查

建议每天或每次发布后检查：

```bash
curl -fsS https://api.example.com/health
curl -fsS https://api.example.com/ready
docker compose -f /opt/treehole/app/compose.yaml -f /opt/treehole/app/compose.home.yaml ps
df -h
tail -n 100 /opt/treehole/logs/api-error.log
```

至少配置以下告警：

- HTTPS 域名不可访问。
- PostgreSQL 或 Redis 容器停止。
- 磁盘可用空间低于 20%。
- API 持续出现 5xx。
- 备份超过 24 小时未成功。
- 证书即将过期。

日志中不得记录手机号、验证码、JWT、聊天正文或完整数据库连接串。

## 14. 常见故障

| 表现 | 优先检查 | 处理方向 |
|---|---|---|
| 外网无法访问，内网正常 | WAN 地址、CGNAT、端口转发、防火墙 | 申请公网入口或修正 80/443 转发 |
| HTTPS 证书申请失败 | DNS 是否指向当前公网 IP，80/443 是否可达 | 修复 DNS 和端口后重载 Caddy |
| App 一直提示网络错误 | APK 内的 API 地址 | 确认使用 HTTPS 域名并重新构建 APK |
| 消息列表加载失败 | API 日志、数据库权限、迁移版本 | 用后端数据库账号重新检查迁移和授权 |
| 登录后提示约定版本变化 | `backend.env` 的换行和版本值 | 使用 Unix 换行，去除版本首尾空白并重启 |
| PostgreSQL 容器启动但后端连接失败 | 密码是否在卷初始化后被修改 | 恢复原密码或执行受控密码变更 |
| Mac 重启后服务未恢复 | Docker Desktop、LaunchAgent、Caddy | 检查登录自启和 `launchctl` 状态 |
| 同学无法覆盖安装新版 | 包名或签名证书变化 | 使用相同包名和同一签名凭据重新构建 |
| IP 变化后全部失联 | DDNS 是否更新 | 修复域名解析；无需重新发 APK |

## 15. 正式对外前的阻断清单

以下任一项未完成，都不建议公开传播：

- [ ] 阿里云短信验证码已接入，开发验证码完全关闭。
- [ ] `NODE_ENV=production` 可以在无开发降级路径的情况下启动。
- [ ] 独立删除账本已经部署并验证。
- [ ] 隐私政策、用户协议、社区规范和注销流程经过审查。
- [ ] 举报、屏蔽、内容审核和滥用限流已经验证。
- [ ] 数据库与上传文件有异机备份，并完成恢复演练。
- [ ] API、Redis、PostgreSQL 均未直接暴露公网。
- [ ] HTTPS、WebSocket、消息通知和真机弱网场景通过测试。
- [ ] Android 签名凭据有至少两份加密备份。
- [ ] 有明确的服务维护者、故障通知渠道和停止服务方案。

## 16. 最终验收清单

### 服务器

- [ ] Mac mini 重启并由专用部署用户登录后，PostgreSQL、Redis、API 自动恢复；Caddy 系统服务自动恢复。
- [ ] `/health` 和 `/ready` 从蜂窝网络访问成功。
- [ ] 只有 80/443 对公网开放。
- [ ] 数据库迁移使用 `treehole` 应用账号完成。
- [ ] 每日备份已落到另一块磁盘或另一台机器。

### App

- [ ] 安装包不是 development client。
- [ ] API 地址为 HTTPS 域名。
- [ ] 新用户可以完成注册和成年声明。
- [ ] 两台不同网络的手机可以互发消息并收到未读提示。
- [ ] App 重启后消息仍能完整加载。
- [ ] 新版 APK 可以覆盖旧版，且账号和聊天记录保留。

### 传播

- [ ] 只通过受控链接分发当前版本 APK。
- [ ] 同时提供版本号、更新说明和 SHA-256。
- [ ] 明确告知用户这是小范围内测以及数据保存位置。
- [ ] 有停止新增用户和紧急下线的操作方案。

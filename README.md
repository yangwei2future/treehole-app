# Quiet Hollow / Treehole App

一个面向受控演示的匿名倾诉与一对一陪伴原型。当前版本覆盖登录与安全约定、匿名发布、限额邀聊、接受/拒绝、聊天、金币账本、举报、拉黑与邀请过期。

> 这是本地受控原型，不应直接作为公开生产服务部署。正式上线前仍需补齐真实短信验证、内容审核、风控、监控告警、隐私与合规评审。

## 演示视频

[观看 Treehole App 双用户交互演示](docs/demo/treehole-app-demo.mp4)

## 一键启动（macOS）

要求：Node.js 22.13+、Homebrew、PostgreSQL 16。

```bash
nvm use
npm ci
brew install postgresql@16
./start.sh
```

打开 <http://127.0.0.1:3001>。演示时可输入任意 11 位手机号，点击“获取验证码”后，服务端会生成一个五分钟内有效、仅可使用一次的随机六位验证码并显示在开发登录页。

`start.sh` 只会创建或使用本机 `treehole_demo` 数据库，随后执行迁移、幂等演示数据准备、Web 构建并启动 API/静态站点。
API 与数据库默认只绑定 `127.0.0.1`；一键启动会为本次进程生成临时 JWT 密钥，不会使用仓库内的固定密钥。

## Docker PostgreSQL

也可以只用 Compose 启动数据库：

```bash
docker compose up -d postgres
cp .env.example .env
set -a && source .env && set +a
npm run db:migrate
npm run db:seed
npm run build:web
npm run server
```

## 开发

分别启动 API 与 Expo Web：

```bash
cp .env.example .env
set -a && source .env && set +a
npm run db:migrate
npm run db:seed
npm run server
```

另一个终端运行：

```bash
EXPO_PUBLIC_API_URL=http://127.0.0.1:3001/api npm run web
```

## 验证

```bash
npm run check:expo
npm test -- --watch=false
TEST_DATABASE_URL="$DATABASE_URL" npm run test:server
TEST_DATABASE_URL="$DATABASE_URL" npm run test:all
npm run build:web
```

数据库不变量属于发布门禁：未设置 `TEST_DATABASE_URL` 时，服务端集成测试会明确失败，而不会静默跳过。

`npm run db:reset` 会清空并重建 **treehole_demo** 的演示数据，仅用于本地测试。

产品、体验和工程决策记录在 `_bmad-output/planning-artifacts/`，实施状态记录在 `_bmad-output/implementation-artifacts/sprint-status.yaml`。

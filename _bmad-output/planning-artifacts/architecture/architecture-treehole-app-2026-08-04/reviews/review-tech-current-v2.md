# Architecture Technology-Current Review v2

审查日期：2026-08-04  
审查范围：最新版 `ARCHITECTURE-SPINE.md`、根 `package.json` / `package-lock.json`、`server/package.json`、`.nvmrc`  
结论：**HOLD — Critical 0 / High 2 / Medium 3 / Low 1**

## Verification performed

- 逐项读取 lockfile v3 的精确包版本与根 package 元数据。
- 使用 `npm ls --all --package-lock-only` 验证 lock graph；仅出现正常 optional peer 缺失，没有必需 peer 冲突。
- 运行 `npm run check:expo`：`expo install --check` 通过，`expo-doctor` 20/20 通过。
- 使用 `jest --showConfig` 验证实际 Jest 配置。
- 核对服务端从 `server/src` 的 Node 模块解析路径与直接依赖版本。
- 检查 Node 版本约束、npm `engine-strict`、PostgreSQL 容器/CI/跨平台文件。

Expo 57 官方矩阵仍支持本架构组合：Node 最低 22.13.x、React 19.2.3、React Native 0.86、React Native Web 0.21.x。[Expo SDK matrix](https://docs.expo.dev/versions/latest/)

## Resolved since v1

- 根 lock 已锁定 Expo 57.0.9、React 19.2.3、RN 0.86.2、RN Web 0.21.2 和 Navigation 7 配套版本。
- `server/package.json` 已从 Express 4 / bcryptjs 2 修正为 Express 5.2.1 / bcryptjs 3.0.3，并与根 lock 的 pg 8.22.0、jsonwebtoken 9.0.3 一致。
- 根 manifest 成为明确安装权威；根脚本可启动 server。
- Jest 29.7.0、jest-expo 57.0.3、RNTL 14.0.1 已进入 devDependencies 与 lockfile，版本/peer 组合可解析。
- `.nvmrc` 与两个 manifest 已声明 Node 22 基线。
- Expo SecureStore 57.0.1、Expo Crypto 57.0.1、Vector Icons 15.1.1 已锁定；Navigation 所需 safe-area 5.7.0 与 screens 4.26.2 也兼容。
- 架构已将 Homebrew 降为便利方式，并声明所有数据库工具使用 `DATABASE_URL`。

## Critical

**0 — 无。**

## High

### H1 — `jest-expo` 已安装但没有启用，UI 测试架构当前是假的

根脚本是 `jest --runInBand`，但没有 `jest.config.*`，`package.json` 也没有 `jest.preset`。`jest --showConfig` 的实际结果为：

- `testEnvironment`: `jest-environment-node`
- 默认 `babel-jest` transform
- 没有 Expo preset 的模块映射/转换配置

因此 AD-12 所述“`jest-expo` + Testing Library 覆盖组件/屏幕行为”尚不可执行；安装包本身不会自动激活 preset。React Native/Expo 模块测试很可能在解析或 native mock 阶段失败。

**关闭条件：**配置 `preset: 'jest-expo'`（package 或独立 config），限定 client test roots/patterns，加入一个渲染 React Native primitive 的 RNTL smoke test，并在 Node 22 下运行通过。测试配置完成后再次检查 `jest --showConfig`，应显示 Expo preset 的环境/transform/mapping。

### H2 — PostgreSQL 16 跨平台基线仍是声明，不是可执行资产

架构写明 CI/非 Homebrew 环境使用 PostgreSQL 16 service container 或外部 `DATABASE_URL`，但仓库当前没有 compose 文件、容器定义、CI workflow 或跨平台 setup 文档。唯一可执行启动方式仍是 `start.sh` 中的 `brew services start postgresql@16`；现有 server 还保留 localhost `DATABASE_URL` fallback。

这意味着 macOS/Homebrew 之外无法从仓库本身复现 schema、seed 和数据库测试，也无法证明 PostgreSQL 16 是 CI 实际基线。

**关闭条件：**至少提供一个版本固定为 PostgreSQL 16 的 compose/CI service 方案、健康检查和显式测试 `DATABASE_URL`，并让 migrate/seed/server-test 在干净环境中可重复运行。Homebrew 脚本可保留，但不得是唯一运行路径。

## Medium

### M1 — Node 范围正确，但当前验证不是在受支持版本上完成

`.nvmrc` 为 `22.13.1`，两个 manifest 为 `>=22.13 <23`，与 Expo 57 和 RNTL 14 的最低要求相容。不过本次实际 shell 是 Node `25.9.0`，且 npm `engine-strict=false`；`engines` 默认只警告、不阻止错误版本执行。因此 Expo Doctor 20/20 并不能替代 Node 22 下的最终验证。

`22.13.1` 也只是满足最低线的旧补丁。建议 `.nvmrc` 固定当前维护的 Node 22 LTS 补丁，同时保留 `>=22.13 <23` 范围；CI 明确使用该补丁。正式 readiness 前必须在 Node 22 运行 install/check/test/build。

### M2 — “根 lock 唯一权威”主要靠约定，`server/package.json` 仍可被独立安装

服务端直接依赖现在与根 lock 精确一致，上一轮的大版本漂移已解决。可是 `server/package.json` 仍是一个有效独立 package，执行 `cd server && npm install` 会创建第二份 lock/node_modules；`comments.install` 不会被 npm 执行或强制。

对受控原型可接受，但建议在根脚本/README/CI 明确只执行 root `npm ci`，并用 CI guard 拒绝 `server/package-lock.json`。更强的方案是 npm workspace 或删除 server 的安装型依赖声明，仅保留一个真实依赖所有者。

### M3 — lockfile 与当前 `node_modules` 有 Expo patch 漂移

lockfile 的可复现 Expo 是 `57.0.9`，架构也写 `57.0.9`；当前已安装目录实际解析为 Expo `57.0.10`。这是 `~57.0.9` 合法 patch 且 Expo check 通过，不构成兼容故障，但说明本地验证没有使用 lock 的干净状态。

Readiness 证据应来自删除/隔离现有 install 后的 root `npm ci`（或全新 CI checkout），然后记录 `npm ls expo`、Expo Doctor、测试与 Web build。不要把当前 node_modules 的 57.0.10 结果当成 lockfile 57.0.9 的验证证据。

## Low

### L1 — Stack 表未列出直接测试运行时 Jest 29.7.0

Stack 列出 jest-expo 与 RNTL，却省略直接 devDependency `jest@29.7.0`。这不会破坏运行，但降低版本审计完整性；建议补入 Jest，并把 safe-area/screens/react-dom/status-bar 归入 supporting runtime 小节。

## Area verdicts

| Area | Verdict | Evidence |
|---|---|---|
| Expo 57 client matrix | PASS | Lock exact；Expo check；Doctor 20/20 |
| Node contract | CONDITIONAL | 文件约束正确，但本次运行在 Node 25，未强制 engines |
| Test tool versions | PASS | Jest 29.7 / jest-expo 57.0.3 / RNTL 14.0.1 已锁定 |
| Test execution config | FAIL | 未启用 jest-expo preset |
| Server dependency ownership | CONDITIONAL PASS | 直接版本一致；仍可能误建第二 lock |
| PostgreSQL 16 local baseline | PASS | `start.sh` 明确 Homebrew 16 |
| PostgreSQL 16 cross-platform baseline | FAIL | 无 compose/CI/setup executable |

## Overall

**HOLD。** 架构技术选择本身已适配当前 Expo 57，且上一轮依赖大版本冲突已修复。进入业务实现前至少关闭 H1；在任何数据库事务/迁移故事宣称可验证前关闭 H2。随后用 Node 22 的干净 `npm ci` 环境运行 Expo check、Expo Doctor、client/server smoke tests 与 Web build，才可升级为 GO。

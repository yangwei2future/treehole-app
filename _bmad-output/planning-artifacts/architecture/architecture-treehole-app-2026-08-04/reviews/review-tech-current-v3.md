# Architecture Technology-Current Review v3

审查日期：2026-08-04  
范围：当前架构、root/server manifests、lockfile、Jest smoke、Compose、env contract  
结论：**HOLD — Critical 0 / High 2 / Medium 2 / Low 1**

## Executed checks

| Check | Result |
|---|---|
| Lockfile exact versions | PASS — lockfile v3，Expo 57.0.10、React 19.2.3、RN 0.86.2、Jest 29.7.0、jest-expo 57.0.3、RNTL 14.0.1 |
| `npm test` | PASS — Expo/RNTL smoke 1/1 |
| Jest effective config | PASS — React Native environment、Expo Babel preset、Expo module mappings 生效 |
| `npm run test:server` | **FAIL** — `Could not find 'server/test'` |
| `npm run check:expo` | PASS — dependencies current for SDK；Expo Doctor 20/20 |
| `docker compose config` | PASS — syntax、healthcheck、port、volume 均可解析 |
| `.env.example` alignment | PASS — DB/user/password/port 与 Compose 一致，client/server variables 齐全 |
| Node actual runtime | CONDITIONAL — `.nvmrc` 22.13.1；本次 shell 实际 Node 25.9.0 |

Expo 57 的核心矩阵仍正确：React 19.2.3、RN 0.86、RN Web 0.21.x，最低 Node 22.13.x。[Expo SDK matrix](https://docs.expo.dev/versions/latest/)

## Closed from v2

- Lockfile 与架构现已统一到 Expo `57.0.10`；Expo Doctor 20/20。
- `jest.config.js` 已启用 `jest-expo` preset，并将 client 测试限制在 `src`。
- RNTL smoke 确实通过 Expo preset 渲染 React Native primitive。
- Compose 和 `.env.example` 已提供跨平台 PostgreSQL 启动合同，数据库健康检查可解析。
- Root/server 直接依赖版本一致：Express 5.2.1、bcryptjs 3.0.3、pg 8.22.0、jsonwebtoken 9.0.3。

## Critical

**0 — 无。**

## High

### H1 — PostgreSQL `16.4` 是过时且存在已修复安全问题的基线

`compose.yaml` 固定 `postgres:16.4-alpine`。PostgreSQL 官方当前 16.x minor 是 `16.14`，官方建议始终运行所选 major 的最新 minor。[PostgreSQL versioning policy](https://www.postgresql.org/support/versioning/)

2026-05-14 的 16.14 发布修复 11 项安全漏洞；官方明确部分漏洞影响所有早于 16.14 的 16.x，其中包含 CVSS 8.8 的越界写入问题。`16.4` 因而不能作为 2026-08 的安全、当前基线。[PostgreSQL 16.14 security release](https://www.postgresql.org/about/news/postgresql-184-1710-1614-1518-and-1423-released-3297/)

**关闭条件：**将受控环境固定到 `postgres:16.14-alpine`（或组织批准的、包含 16.14 修复的 digest），同步架构精确 minor，重新运行 `docker compose config` 和迁移/事务测试。不要用旧 minor 换取表面可复现性。

### H2 — 声明的 server test 命令当前必然失败

根 manifest 声明 `test:server: node --test server/test`，server manifest 也声明 `node --test test`；当前没有 `server/test`。实际执行根命令返回 `Could not find 'server/test'`。

AD-12 将 `node:test` 作为 services/repositories 与事务边界的验证手段，因此这不是“尚无覆盖率”而是公开脚本不可执行。任何 clean-install/CI 若调用声明的完整检查都会失败，也无法验证新的 PostgreSQL 基线。

**关闭条件：**至少添加一个不依赖全局进程的 server smoke（优先验证 `createApp(deps)` 和配置失败行为），让无 DB 的 server unit smoke 通过；数据库 smoke 在 PostgreSQL 16.14 healthcheck 后运行。若暂不提供 server tests，应删除不可用脚本并把 AD-12 标为待实现，但那仍不满足 implementation-readiness 的测试缝目标。

## Medium

### M1 — Node 22 合同已写入文件，但本轮证据仍来自 Node 25

`.nvmrc` 为 22.13.1，两个 manifests 允许 `>=22.13`，这与 Expo 57 最低要求一致；架构也明确 CI 应运行该 exact baseline。但仓库没有可见 CI workflow，本轮命令实际在 Node 25.9.0 运行。Node 25 不能证明 Node 22 最低线下没有使用较新 API。

**建议：**最终 gate 在 `nvm use` 后重跑 root `npm ci`、Expo check、client/server tests 与 Web build；CI 明确读取 `.nvmrc`。Node 22.13.1 作为“最低兼容性 lane”可以保留，另设维护中的 Node 22 最新 patch lane 更安全。

### M2 — Root-only dependency ownership仍是 convention，而非机制

版本冲突已消除，当前从 `server/src` 会解析到根依赖，因此受控原型可复现。但 `server/package.json` 仍可被独立 `npm install` 并生成 nested lock；架构所说“CI rejects a nested lock”尚无 CI guard 实现。

**建议：**添加脚本/CI 检查拒绝 `server/package-lock.json` 与 `server/node_modules`，或转成明确 npm workspace。此项不再阻塞实现，但应在首次 CI 落地时关闭。

## Low

### L1 — Stack 表缺少直接 Jest 版本和 PostgreSQL exact minor

实际直接 devDependency 是 Jest 29.7.0，但 Stack 只列 jest-expo 与 RNTL；PostgreSQL 表只写 major 16，而 Compose 写 16.4。技术审计应同时列 Jest 29.7.0，并把 PostgreSQL 表写成已批准 exact baseline（修复后应为 16.14）。

## Area verdicts

| Area | Verdict |
|---|---|
| Expo 57.0.10 / React / RN lock | PASS |
| Expo Doctor / package compatibility | PASS |
| Jest Expo preset and client smoke | PASS |
| Server test seam | FAIL |
| Dependency major ownership | PASS with medium enforcement debt |
| Compose/env cross-platform shape | PASS |
| PostgreSQL security-current baseline | FAIL |
| Node declared baseline | PASS on paper, not runtime-verified |

## Overall gate

**HOLD。** 技术骨架已非常接近 GO，Expo 57.0.10、Jest Expo smoke、Compose 结构与 env 合同均通过。只需关闭两个明确 High：把 PostgreSQL 升到安全的当前 16.14 baseline，并让 `npm run test:server` 成为真实可执行的 smoke。完成后在 Node 22 干净安装环境复跑全部检查，可升级为 GO。

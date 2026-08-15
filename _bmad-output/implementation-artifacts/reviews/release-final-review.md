# Treehole App 第二轮独立发布就绪复审

日期：2026-08-05  
范围：当前工作区最新实现；重点复核首轮 H1–H5、Node 22、构建、启动与 README。  
审查方式：代码只读审查、真实 PostgreSQL 16 测试、Node 22.13.1 干净安装/测试/构建、启动冒烟。未修改产品代码。  
结论：**GO（仅限 README 所定义的本地受控原型）**

## 结论摘要

首轮 5 个 High 发布阻断项均已实质关闭，当前没有残留 Critical 或 High。安全入口与 block 可见性、seeded random、稳定 operation limiter、邀请锁序/竞争/过期、数据库测试防假绿均同时具备实现和回归证据。Node 22.13.1 的干净 `npm ci`、客户端测试、真实数据库服务测试和 Web build 已通过；Web/iOS/Android 最新代码也均成功导出 bundle；`start.sh` 在替代端口完成迁移、seed、构建、API/静态站点启动，`/health`、`/ready` 和首页均可访问。

因此可升级为 **GO**，但这个 GO 不改变 README 的范围声明：它是本地受控演示原型，不是公开生产服务或应用商店发布批准。

## 首轮 H1–H5 关闭情况

| 门禁 | 状态 | 复审证据 |
|---|---|---|
| H1 block 与安全入口 | **Closed** | `listInvitations` 同时过滤 `blocked` 和有效 block；PostDetail、Invitation、Chat 均有单层安全操作、独立举报/屏蔽和明确二次确认；客户端使用 `blockTarget(type,id)`，服务端在对象授权范围内解析对方 ID，不再向普通 DTO 暴露稳定 author/other user ID；blockTarget 同 key 可重放；真实 DB 测试证明双方邀请隐藏、旧会话永久只读且 unblock 不恢复。 |
| H2 seeded random 与 CTA | **Closed** | random 使用 server seed 与 `md5(seed:id)` rank，后续 cursor 为 exclusive `(rank,id)`；真实 DB 测试验证同 seed 稳定且下一页无重复；“安静听一听”会发起 refresh、显示 pending/结果反馈，并有客户端行为测试。 |
| H3 稳定 operation limiter | **Closed** | 路由分别建立 `post.write`、`invitation.write`、`message.send`、`report.create` 等 actor+operation bucket，登录按 IP；不再使用具体 resource path；契约测试用三个不同 conversation path 验证第 3 次稳定返回 429；过期 bucket 有周期 sweep。 |
| H4 锁序、竞争与过期 | **Closed** | create/transition/expire 按 user（同类 ID 升序）→post→invitation 获取行锁；UnitOfWork 对 40001/40P01 最多重试两次；真实并发测试证明两个邀请者竞争最后名额时仅一个成功、只扣 1 枚；过期接受原子退款、不建会话、409 结果可重放。idempotent command 使用 SAVEPOINT，业务错误可安全持久化而不留下部分写入。 |
| H5 测试门禁 | **Closed** | 缺少 `TEST_DATABASE_URL` 时测试明确失败，不再 skip/假绿；配置测试库后 18/18 服务测试通过。Node 22.13.1 干净副本执行 `npm ci`、27/27 客户端测试、18/18 服务测试和 Web build 全过。 |

## 本轮实跑证据

| 检查 | 结果 |
|---|---|
| Node 22.13.1 干净临时副本 `npm ci` | PASS，858 packages installed from root lockfile |
| Node 22.13.1 `npm test -- --watch=false` | PASS，9 suites / 27 tests |
| Node 22.13.1 + PostgreSQL 16 `npm run test:server` | PASS，18 tests / 0 skipped |
| 未设置 `TEST_DATABASE_URL` 的 `npm run test:all` | 预期 FAIL，明确提示数据库测试不可跳过 |
| `npm run check:expo` | PASS，Expo Doctor 20/20 |
| Node 22.13.1 `npm run build:web` | PASS，Web bundle 约 1.4 MB |
| Node 22.13.1 `expo export --platform all` | PASS，Web/iOS/Android bundle 均生成 |
| `./start.sh`（`PORT=3101`） | PASS，迁移到 `004_report_reason_codes.sql`、seed、build、API 启动 |
| `GET /health` | PASS，200 / `status:ok` |
| `GET /ready` | PASS，200 / schema `004_report_reason_codes.sql` |
| `GET /` | PASS，返回构建后的 Web HTML |

注：默认 3001 在复审机器上已被另一个进程占用，因此首次启动得到正常的 `EADDRINUSE`；改用脚本已支持的 `PORT=3101` 后完整启动成功。这是审查环境端口占用，不是仓库启动缺陷。

## Critical

无。

## High

无。

## 残留 Medium（不阻塞本地受控原型）

### M1 — 数据库集成测试仍会向共享测试库提交数据

当前套件使用随机 run ID 避免互相冲突，因此可重复运行且本轮多次通过；但尚未实现架构 Story 1.3 所描述的 outer transaction + rollback harness。长期运行会积累测试记录，也不能天然保证每个 case 的物理隔离。建议 CI 为每次 job 创建临时数据库，或恢复 joined UnitOfWork + outer rollback。

### M2 — Discover 客户端未提供“加载下一页”入口

服务端 seeded cursor 契约已经实现并有测试，CTA refresh 会获取一个新 seed/新批次，足以支持当前“有限一批、下拉换一批”的受控体验；但客户端没有消费 `nextCursor + seed` 的后续分页入口。如果 Story 2.2 的“后续批次”仍是硬验收，应在下一迭代补齐或把产品契约明确收敛为 refresh-only batch。

### M3 — Web auth guard 的直接 URL 契约仍缺自动化证据

Login/SafetyGate 仍在 `NavigationContainer` 外条件渲染，而 linking config 声明了 Login/SafetyGate、RootNavigator 未注册它们。当前构建和静态 fallback 正常，但 `/login`、`/safety`、受保护深链登录回跳、刷新与浏览器返回仍没有浏览器 E2E。建议用 Playwright/浏览器测试固定这些行为。

### M4 — 版本化 DTO 契约产物仍不完整

`server/src/contracts` 仍只有 list envelope、session、user；posts、invitations、conversations、messages、coins、reports 缺少共享 schema/fixture。运行时 mapper 已修复本轮字段漂移并通过测试，但补齐 AD-19 的契约文件可降低未来客户端/服务端再次分叉的风险。

### M5 — 实施状态文件仍全部为 backlog（复审后已关闭）

复审时 `_bmad-output/implementation-artifacts/sprint-status.yaml` 与实际实现不一致；主流程已在最终收口时将 5 个 epic 和 24 个 story 更新为 `done`，并保留 retrospective 为 optional，本项已关闭。

### M6 — 缺少真机/浏览器完整旅程测试

最新代码已在 Web/iOS/Android 成功编译导出，客户端行为测试覆盖主要交互闭环；主流程与 UX 复审已在真实浏览器走通登录→协议→发现→邀请→接受→聊天→屏蔽，并完成 320/390 px 验证。尚缺 iOS simulator 或 Android emulator 的同等真机/模拟器证据；公开发布前必须补齐并自动化。

## README 与启动判断

- README 清晰标注“本地受控原型，不应直接作为公开生产服务部署”，与本次 GO 范围一致。
- `.nvmrc` 固定 `22.13.1`，README 使用 `nvm use` + `npm ci`，本轮已用同版本干净复现。
- Compose 固定 PostgreSQL `16.14-alpine` 且只绑定 `127.0.0.1:5432`，有 healthcheck。
- `start.sh` 生成随机 32-byte JWT secret，不再使用仓库固定 secret；默认 host 为 `127.0.0.1`，支持覆盖 PORT/HOST。
- 启动顺序为 migrate→demo seed→Web build→API，API 自身不隐式改 schema；`/ready` 验证所需 migration 004。
- README 的测试命令显式要求 `TEST_DATABASE_URL="$DATABASE_URL"`，与“无测试库即失败”的安全门禁一致。

## 最终门禁

**GO — 可用于 README 所定义的本地受控演示。**

不包含以下授权：公网部署、真实用户数据、真实短信登录、应用商店发布或无人值守 UGC 运营。上述场景仍需按 README 补齐真实认证、内容审核/响应机制、风控、监控告警、隐私与合规评审，并关闭至少 M3/M6。

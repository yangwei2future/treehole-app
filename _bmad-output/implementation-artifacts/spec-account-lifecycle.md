---
title: '账号换绑与删除生命周期'
type: 'feature'
created: '2026-08-07'
status: 'done'
review_loop_iteration: 0
baseline_commit: '204c24217f623356a568a9f22624e55d60c71e37'
context:
  - '_bmad-output/planning-artifacts/architecture/architecture-treehole-app-2026-08-06/ARCHITECTURE-SPINE.md'
  - '_bmad-output/implementation-artifacts/spec-core-account-session.md'
---

<frozen-after-approval reason="approved account architecture and explicit delegated continuation">

## Intent

**Problem:** 核心登录会话已具备，但手机号仍不可自助换绑，账号也没有七天注销冷静期、恢复、管理员立即永久删除及墓碑化闭环。

**Approach:** 沿用 AccountService、OTP、operation intent、会话版本和幂等边界，新增当前号＋新号双验证换绑；新增注销申请/恢复受限流程；新增签名删除账本、幂等 worker、管理员封禁删除和一对一墓碑投影，并提供客户端入口。

## Boundaries & Constraints

**Always:** `account_id` 不随换绑改变；换绑验证当前号和未占用新号并强制重新登录；注销申请立即冻结并退出，七天内仅原手机号 OTP 可恢复；期满幂等墓碑化；管理员删除无冷静期、无登录/原因页/申诉；已投递聊天保留且永久只读；昵称/简介/城市/头像/手机号/推送/未打开树洞清除；管理员删除手机号 HMAC 进入永久封禁；所有安全动作写审计且不含敏感正文。

**Ask First:** 需要删除已投递聊天、改变七天期限、允许被删手机号重新关联旧账号、取消管理员永久封禁或读取聊天正文作为身份材料时停止确认。

**Never:** 不做多设备管理、自助处理旧号不可用、公开账号 ID、用户搜索、身份证采集或管理员申诉页；不在数据库或日志中存手机号/验证码/Token 明文；不得把多个已删除用户合并到共享墓碑。

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| 正常换绑 | 当前号 OTP＋新号 OTP＋幂等键 | 同事务替换凭证、审计、提升版本并退出 | 新号占用/封禁/票据过期稳定失败 |
| 注销申请 | Access＋原号新鲜 OTP | `pending_deletion`、截止七天、撤销会话 | 重试精确返回同一请求 |
| 冷静期恢复 | 原手机号 OTP | 恢复同一账号并签发新会话 | worker 已认领则不可恢复 |
| 到期删除 | scheduled 且到期 | 账本确认后墓碑化、清理、会话只读 | 可重试且不重复清理 |
| 管理员删除 | 管理凭证＋原因 | 先写账本，再禁用/封禁/墓碑化 | 任一步失败不谎报成功 |
| 删除后重注册 | 用户注销旧手机号 | 创建全新 account_id | 管理员封禁号码拒绝注册 |

</frozen-after-approval>

## Code Map

- `server/migrations/021_account_lifecycle.sql` -- 换绑 intent、删除请求、封禁、outbox/账本状态。
- `server/src/account/` -- 换绑、注销恢复、管理员删除和墓碑唯一写边界。
- `server/src/deletion/` -- 签名追加账本、到期 worker、幂等物理清理。
- `server/src/app.js`、`server/src/server.js` -- 用户、受限恢复及管理路由。
- `src/screens/`、`src/session/`、`src/services/api.js` -- 换绑和注销客户端流程。
- `server/test/`、`src/**/__tests__/` -- 生命周期、并发、幂等、墓碑和界面回归。

## Tasks & Acceptance

**Execution:**
- [x] 新增 021 增量迁移及完整字段/表备注，018→021 可重放。
- [x] 实现当前号＋新号 OTP 的换绑 intent 和强制重新登录。
- [x] 实现注销申请、受限状态查询、冷静期 OTP 恢复。
- [x] 实现签名追加删除账本、到期 worker、管理员立即删除和永久手机号封禁。
- [x] 实现独立墓碑、资料/凭证/推送/未投递内容清理与会话永久只读。
- [x] 在“我的”接入换绑、注销入口及 pending-deletion 恢复界面。
- [x] 覆盖幂等、并发认领、删除后新账号、管理员封禁和数据保留测试。

**Acceptance Criteria:**
- Given 活跃账号，when 双 OTP 换绑完成，then account_id/聊天/金币不变且所有旧 Token 失效。
- Given 注销申请，when 七天内以原号 OTP 恢复，then 同一账号恢复；when 到期 worker 认领，then 不可恢复。
- Given 永久删除，when 查询历史聊天，then 对方仍看到正文但对方资料统一为“已注销用户”、默认头像且会话只读。
- Given 用户注销号码再次注册，then 生成新 account_id；Given 管理员删除号码，then 永久拒绝注册。
- Given worker 或管理员请求重试，then 删除账本、墓碑化和物理清理均不重复且结果一致。

## Spec Change Log

## Design Notes

删除账本采用接口隔离；本地和测试使用 HMAC 签名的仅追加文件适配器，生产未配置独立账本适配器时必须 fail-closed。阿里云短信仍不在本阶段实现。

## Verification

**Commands:**
- 隔离 PostgreSQL 从空库应用全部迁移并运行完整后端测试。
- `npm test -- --watch=false`
- `npm run build:web`
- `git diff --check`

**Manual checks:**
- 两台模拟器验证换绑后旧端退出、注销后恢复、历史聊天墓碑投影。

## Suggested Review Order

**生命周期事务**

- 唯一服务边界串联双 OTP、幂等、注销与恢复。
  [`accountLifecycleService.js:9`](../../server/src/account/accountLifecycleService.js#L9)

- 迁移定义 intent、删除请求、封禁和数据库只读不变量。
  [`021_account_lifecycle.sql:1`](../../server/migrations/021_account_lifecycle.sql#L1)

**永久删除**

- Worker 以租约、退避和签名账本驱动墓碑化清理。
  [`deletionWorker.js:3`](../../server/src/deletion/deletionWorker.js#L3)

- 账本适配器本地可验、生产缺外部端点即关闭。
  [`deletionLedger.js:76`](../../server/src/deletion/deletionLedger.js#L76)

- 管理员独立鉴权并升级现有冷静期请求。
  [`adminDeletionRouter.js:6`](../../server/src/deletion/adminDeletionRouter.js#L6)

**客户端流程**

- 双验证码换绑完成后清理旧会话。
  [`PhoneChangeScreen.js:11`](../../src/screens/PhoneChangeScreen.js#L11)

- 注销页明确七天冷静期与数据影响。
  [`AccountDeletionScreen.js:5`](../../src/screens/AccountDeletionScreen.js#L5)

- 受限恢复页只允许状态查询与原号恢复。
  [`PendingDeletionScreen.js:11`](../../src/screens/PendingDeletionScreen.js#L11)

**验证**

- 生命周期集成测试覆盖竞争、墓碑与管理员封禁。
  [`account-lifecycle.test.js:1`](../../server/test/account-lifecycle.test.js#L1)

- 客户端测试覆盖凭证互斥与网络故障保留。
  [`SessionContext.test.js:1`](../../src/session/__tests__/SessionContext.test.js#L1)

**Automated result (2026-08-07):**
- 全新隔离 PostgreSQL 从 001 应用到 021 成功，完整后端 60/60 通过。
- 客户端 14 个测试套件、42 项测试通过；Web Export 通过。
- `git diff --check` 通过，仅显示仓库既有换行符提示。

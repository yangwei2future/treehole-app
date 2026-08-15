---
title: '核心账号注册与单设备会话'
type: 'feature'
created: '2026-08-07'
status: 'done'
review_loop_iteration: 0
baseline_commit: 'fa49e09b60ee8fb801e87f82d68e70b0c7a03eb7'
context:
  - '_bmad-output/planning-artifacts/architecture/architecture-treehole-app-2026-08-06/ARCHITECTURE-SPINE.md'
  - '_bmad-output/project-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** 当前开发 OTP 会直接 upsert 用户并签发7天单JWT，缺少首次注册确认、Refresh轮换、单设备撤销和手机号安全存储。

**Approach:** 保留随机开发验证码和可替换短信网关，增量扩展 `app_users`，交付 OTP验证→已有账号登录/新账号注册→15分钟Access＋轮换Refresh→客户端自动刷新及Socket重新鉴权的核心链路。

## Boundaries & Constraints

**Always:** 保留现有主键、外键、聊天、金币和演示数据；手机号采用版本化HMAC查询与AES-GCM密文；Refresh仅服务端哈希、客户端SecureStore；新登录提升 `session_version`，HTTP每请求与Socket每事件校验；首次注册原子创建随机身份、双钱包、18岁及协议证据；日志不含手机号、验证码、Token或聊天正文。

**Ask First:** 需要修改001–018迁移、重命名 `app_users`、改变聊天/金币契约、降低Token安全规则或接入真实短信时停止确认。

**Never:** 不实现换绑、注销、管理员删除、墓碑、用户搜索、公开账号ID或阿里云短信；不得使用万能验证码、把Access放AsyncStorage、存Refresh明文，或在生产返回 `debug_code`。

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| 已有账号登录 | 有效OTP、已注册 | 返回新Token对并撤销旧会话 | 旧端收到 `SESSION_REVOKED` |
| 新账号验证 | 有效OTP、未注册 | 返回10分钟一次性注册票据，不建号 | 过期/重放返回稳定错误 |
| 完成注册 | 票据＋18岁及当前协议 | 原子创建身份、钱包、证据和会话 | 缺确认不建号；重试不重复发币 |
| Access过期 | 有效Refresh、并发请求 | 单飞轮换一次，各请求仅重放一次 | Refresh无效则清理会话 |
| Refresh重放 | 已轮换Token再次使用 | 撤销会话并提升版本 | 所有客户端重新登录 |
| 开发OTP | 本地/测试 | 随机6位、5分钟、一次性并显示 | 生产启用时拒绝启动 |

</frozen-after-approval>

## Code Map

- `server/migrations/019_core_account_sessions.sql` -- 增量凭证、注册票据、Refresh会话与同意证据。
- `server/src/account/` -- OTP、手机号加密、Token、注册和会话边界。
- `server/src/{app,middleware,realtime,config}.js` -- 路由、统一授权、Socket复验和环境门禁。
- `package.json`、`compose.yaml` -- Redis客户端与本地共享验证码/频控基础设施。
- `src/session/`、`src/services/{http,api,realtime}.js` -- 双Token、刷新单飞、请求重放与实时重连。
- `App.js`、`src/screens/{LoginScreen,RegistrationScreen,SafetyGateScreen}.js` -- 登录、首次注册和协议升级门禁。

## Tasks & Acceptance

**Execution:**
- [x] `server/migrations/019_core_account_sessions.sql` -- 新增带注释结构；回填legacy凭证并排除系统助手。
- [x] `server/src/account/` -- 实现开发OTP/频控、HMAC加密、注册事务、RS256 Access和Refresh原子轮换。
- [x] `server/src/{app,middleware,realtime,config}.js` -- 接入OTP/注册/刷新/退出与逐请求、逐事件鉴权。
- [x] `package.json`、`compose.yaml` -- 固定Redis依赖并提供本地服务；Redis故障时认证fail-closed。
- [x] `src/session/`、`src/services/` -- Refresh持久化、Access内存态、401单飞刷新和Socket重连。
- [x] `App.js`、`src/screens/` -- 实现票据仅驻内存的首次注册界面及旧设备退出提示。
- [x] `server/test/`、`src/**/__tests__/` -- 覆盖矩阵、迁移兼容、并发和回滚。

**Acceptance Criteria:**
- Given 存量018数据库，when 应用019，then 聊天、金币、头像和系统助手数据不变且重复迁移无操作。
- Given 同账号第二台设备登录，when 第一台执行HTTP或Socket操作，then 第一台立即失效且第二台有效。
- Given 冷启动仅有Refresh，when 会话有效，then 不闪登录页地恢复用户和协议状态。
- Given 生产缺正式短信网关或认证密钥，when 启动，then 明确失败且不降级。

## Spec Change Log

## Design Notes

本阶段只做加法迁移，不执行终态的 `app_users → accounts` 重命名；全局 `runtime_state.epoch` 暂留作运维总开关，单设备撤销以 `session_version` 为准。

## Verification

**Commands:**
- `TEST_DATABASE_URL=postgres://localhost:5432/treehole_demo npm run test:server` -- 新旧后端契约全部通过。
- `npm test -- --watch=false` -- 客户端会话、注册、HTTP和导航测试通过。
- `npm run build:web` -- Web构建成功。
- `npx expo-doctor` -- 不新增Expo兼容问题。

**Manual checks:**
- 两台Android模拟器同手机号依次登录，确认旧端退出、新端聊天和推送注册正常。

## Suggested Review Order

**服务端账号边界**

- 从唯一写入口理解注册、会话轮换和安全审计。
  [`accountService.js:17`](../../server/src/account/accountService.js#L17)

- Access/Refresh 签发和生产 RS256 约束集中在此。
  [`tokenService.js:6`](../../server/src/account/tokenService.js#L6)

- Redis Lua 保证验证码频控与消费原子性。
  [`otpStore.js:1`](../../server/src/account/otpStore.js#L1)

**实时与客户端会话**

- Socket 逐事件复验并主动撤销旧设备连接。
  [`realtime.js:55`](../../server/src/realtime.js#L55)

- 客户端负责内存 Access、SecureStore Refresh 与单飞恢复。
  [`SessionContext.js:80`](../../src/session/SessionContext.js#L80)

- 首次注册仅在内存持有一次性票据。
  [`RegistrationScreen.js:20`](../../src/screens/RegistrationScreen.js#L20)

**数据与验证**

- 增量迁移保留旧账号主键并补齐会话结构。
  [`019_core_account_sessions.sql:1`](../../server/migrations/019_core_account_sessions.sql#L1)

- 安全边界回归覆盖生产门禁和旧 JWT 拒绝。
  [`account-security-boundaries.test.js:1`](../../server/test/account-security-boundaries.test.js#L1)

- 客户端回归覆盖刷新并发与会话恢复。
  [`SessionContext.test.js:1`](../../src/session/__tests__/SessionContext.test.js#L1)

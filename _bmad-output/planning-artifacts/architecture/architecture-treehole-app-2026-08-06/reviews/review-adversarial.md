# Adversarial Architecture Review

**Document:** `ARCHITECTURE-SPINE.md`
**Lens:** 两个下层实现单元逐字遵守全部 AD，仍能否产出互不兼容的共享契约
**Verdict:** **CHANGES REQUIRED**

主干已经明确了业务取舍和大部分边界，但下列缝隙仍允许互不兼容的合法实现。它们集中在会话失效时刻、Redis 与 PostgreSQL 之间的一次性票据、删除所有权/数据形状、短信幂等，以及客户端协议。若不在进入 story 拆分前收紧，最可能出现的是 API、Socket.IO、worker 和客户端各自“正确”，联调时才发现状态机不一致。

## 1. 单会话只规定“授权时检查”，没有规定已连接 Socket 的失效语义

**冲突场景 A**

- HTTP 团队在每个请求中查询 `accounts.session_version`。
- Socket.IO 团队只在握手 middleware 中查询一次；连接建立后将账号状态缓存到 `socket.data`。
- 用户在新设备登录，事务正确提升 `session_version`；旧设备 HTTP 立即 401，但旧 Socket 仍能继续发消息，直到断线重连。

**冲突场景 B**

- 另一支 Socket.IO 团队在每个事件上重查 PostgreSQL，因此旧设备立即失败。
- 两支实现都满足“HTTP 与 Socket.IO 在授权时比对 token 声明和当前版本”，但其安全和用户行为不同。

此外，文档没有固定 Socket 认证载荷、失败事件、ack 错误形状以及 Access Token 刷新后是否原连接换 token。客户端团队可能选择在原连接上发 `auth:update`，服务端团队可能要求断开重连，两者无法互通。

**可执行收紧建议**

1. 明确 `authorizeSession` 必须用于 Socket 握手和**每一个需要认证的入站事件**；不得只依赖握手缓存。
2. `session_version` 提升提交后，通过 outbox 发布 `account.session_invalidated.v1`；所有 Socket 实例订阅后断开该 `account_id` 的连接。逐事件检查是安全兜底，主动断开是时延优化。
3. 固定协议：Socket 握手只接受 `auth.accessToken`；Access Token 更新必须断开并用新 token 重连，不支持连接内换 token。
4. 固定失败结果：事件 ack 使用 `{ ok:false, error:{ code:'SESSION_REVOKED', message } }`，服务端随后以固定 reason 断开；HTTP 对应固定为 `401 SESSION_REVOKED`。客户端收到任一结果都清 SecureStore 并回登录页。
5. 明确版本比较所用读一致性：安全相关写事务提交后，新入站请求必须读 PostgreSQL 主库或具有明确一致性保证的权威 session store，不能读无界延迟副本。

## 2. `registration_ticket` 的一次性消费跨 Redis/PostgreSQL，没有原子边界

**冲突场景 A**

- 认证团队把票据存 Redis，`register/complete` 先用 Lua 删除票据，再开始 PostgreSQL 注册事务。
- 数据库暂时失败时，手机号已经验证成功，但票据永久丢失，用户必须重新收短信。

**冲突场景 B**

- 另一团队先提交 PostgreSQL 注册，再删除 Redis 票据。
- 删除前进程崩溃或两个请求并发，票据可被重复使用；虽然手机号唯一约束可能挡住第二次账号创建，但第二次返回冲突而非第一次的成功结果，客户端重试语义不一致。

两种实现都满足“一次性消费”“Redis 只存票据”“单事务创建账号”，但失败恢复和 API 结果不兼容。`Idempotency-Key` 也未定义作用域和重放结果，无法弥合该缝隙。

**可执行收紧建议**

1. 将 OTP 验证后形成的注册授权拆成两部分：Redis 仅保存短期 OTP/防重放状态；验证成功时在 PostgreSQL 创建 `registration_intents(id UUID, phone_hmac, install_id_hmac, expires_at, consumed_at, result_account_id)`。客户端拿到签名且只含 intent UUID 的 ticket。
2. `register/complete` 在同一 PostgreSQL 事务中 `SELECT ... FOR UPDATE` intent、校验未过期、创建账号及钱包/协议、写 `consumed_at/result_account_id` 和幂等结果。这样账号创建和 ticket 消费具有一个事务所有者。
3. 明确相同 `Idempotency-Key` 的请求体摘要必须相同，并返回第一次已提交响应；同 key 不同请求体返回 `409 IDEMPOTENCY_CONFLICT`。key 的唯一范围固定为 `(operation, authenticated-or-ticket-subject, key)`。
4. 对同一手机号存在并发 intent 时，账号唯一约束失败必须回读既有 intent 的结果；不得把“网络重试”解释成新登录或第二个社区身份。

## 3. 删除流程存在双写所有权，且“立即删除”与完成状态没有唯一状态机

**冲突场景 A**

- AD-16 规定 `AccountService` 是账号状态唯一写入入口，并说管理员删除在 PostgreSQL 事务内完成。
- 管理员 API 因而直接写 `accounts.status='deleted'`、`deleted_at`，再投递清理任务。

**冲突场景 B**

- AD-17 规定只有所有清理步骤完成后才能提交 `deleted_at`。
- worker 因而保持账号 `active` 或复用 `pending_deletion`，清理完成后直接写 `accounts`。

前者违反 AD-17 的完成定义，后者造成 worker 绕过 AD-16 的唯一写入口；若复用 `pending_deletion`，又可能错误允许管理员删除用户进入七日取消流程。当前限定只有三个 lifecycle 状态，也没有表达“管理员已不可登录但物理清理中”。

**可执行收紧建议**

1. 指定唯一编排者为 `AccountDeletionService`；HTTP admin adapter、用户注销入口和 worker 都只能调用它。把 AD-16 的“AccountService”改成该应用服务集合的明确写权限表，禁止 repository 被路由/worker 直接调用。
2. 不增加公开生命周期状态也可以：管理员事务原子提升 `session_version`、创建 `deletion_requests(kind='admin', recoverable=false, execution_status='queued')`、写 banlist/outbox；授权器只要存在有效 admin deletion request 就拒绝。`accounts.status` 在清理完成时才变 `deleted`。
3. 为 `deletion_requests` 固定状态机：`scheduled -> executing -> completed | retryable_failed | terminal_failed`；用户请求另有 `cooling_off -> cancelled | scheduled`。明确每条允许转换、事务所有者和重试条件。
4. “立即永久删除”需要定义用户可观察 SLA：建议解释为管理员事务提交后立即不可登录/不可被新业务引用，数据清理异步且有内部 SLA；不得解释为同一 HTTP 请求内完成对象存储等外部删除。
5. 明确 `deleted_at` 仅代表在线主存储清理完成，不代表备份过期；头像删除任务“入队”与 AD-17 的“全部完成”需二选一。建议增加 `media_delete_completed_at`，只有对象存储确认不存在后才能完成，而不是仅入队。

## 4. “墓碑账号”没有固定关系形状，会导致消息、会话和资料投影不兼容

**冲突场景 A**

- 数据团队为每个注销账号保留原 `accounts` 行，清空凭证/资料，并将该行视为独立墓碑。`messages.sender_account_id` 不变，会话参与者仍引用原账号。

**冲突场景 B**

- 另一团队建立一个全局共享“已注销用户”账号，把所有历史消息和会话参与者 FK 改到该账号，然后删除原账号行。

二者都符合“已投递消息正文保留并归属不可登录墓碑账号、投影为已注销用户”，但共享数据形状完全不同。方案 B 会让同一会话两位已注销参与者坍缩为同一个 participant，并可能触发唯一约束；方案 A 则保留可用于关联的内部主体。当前也未固定 `posts_v2`、conversation、message 外键的 `ON DELETE` 行为，以及“最新资料”是快照还是动态 join。

**可执行收紧建议**

1. 明确采用**每原账号一个不可登录墓碑主体**：保留 `accounts.id/public_uuid/status/deleted_at` 作为引用完整性锚点，清除 `phone_credentials`、refresh、profile 原值等个人信息；禁止把多个账号重映射到全局共享账号。
2. `community_profiles` 可以保留同一行但只写固定墓碑值，或建立 `deleted_account_tombstones(account_id, display_label)`；必须二选一并写进 ERD。建议保留 profile 行并固定 `display_name='已注销用户'`、默认头像键、空简介/城市。
3. 固定 FK：历史 `messages.sender_account_id`、`conversation_participants.account_id` 使用 `ON DELETE RESTRICT` 且不改写；未接收 posts 由删除任务显式删除，不依赖 cascade；凭证、token 等私密子表显式删除。
4. 公共 DTO 不应传内部 account id；为会话参与者固定一个仅在该会话范围稳定的 `participant_uuid`。删除后继续返回该 participant UUID 和墓碑投影，避免客户端列表 key 变化。
5. 明确资料展示为读取时动态投影“当前 profile”；消息正文不保存昵称/头像快照。若产品以后需要历史快照，应通过新 AD 变更。

## 5. 短信 `sms_request_id` 只要求“先落账”，无法定义重复发送还是丢发送

**冲突场景 A**

- 实现先写 `sms_requests(status='sent')` 再调用 Aliyun；进程在外部调用前崩溃。重试看到已落账便返回成功，用户永远收不到短信。

**冲突场景 B**

- 实现先写 `pending`，调用成功后更新 `sent`；Aliyun 已接收但响应丢失时仍为 pending，worker 重试会发送第二条验证码。

两者都满足“先以 sms_request_id 幂等落账”，但由于供应商 API 没有幂等保证，无法同时保证不丢和不重。文档也没说 `sms_request_id` 由客户端还是服务端生成、一次重试是否复用 OTP，以及频控在重复请求时是否再次扣减。

**可执行收紧建议**

1. 明确客户端为每次点击生成 UUID `requestId`；同手机号 HMAC、用途、安装实例和 requestId 唯一。相同 requestId 必须复用同一 OTP、频控决策和响应，不再扣频控。
2. 固定交付选择：鉴于重复验证码会造成困惑和费用，P0 采用 **at-most-once dispatch**。数据库/Redis 原子 claim 从 `created` 转为 `dispatching` 后只调用供应商一次；超时记为 `delivery_unknown`，不自动重发，客户端需在 60 秒后以新 requestId 请求新验证码。
3. 固定状态：`created -> dispatching -> accepted | rejected | delivery_unknown`；保存供应商 request id、错误分类和脱敏观测字段，禁止保存 OTP 明文。
4. API 固定统一返回 `{ requestId, retryAfterSeconds: 60, expiresInSeconds: 300 }`；为了防枚举，即使供应商拒绝也不向客户端暴露账号存在性或供应商细节。运维告警通过内部状态完成。
5. 明确 OTP 只有在供应商返回 accepted 后可验证；`delivery_unknown` 的 OTP 不得接受，否则用户收到延迟短信后会遇到不可预测行为。

## Required resolution before implementation decomposition

建议至少把以上五项收紧内容并入主干后再拆分 stories。优先级顺序：

1. 注册 ticket 的 PostgreSQL 原子消费边界；
2. 删除编排服务、内部执行状态机和墓碑数据形状；
3. Socket 每事件授权及主动断开协议；
4. 短信 at-most-once 的明确取舍；
5. HTTP/Socket 客户端错误和幂等响应的固定形状。

若只修前三项，系统可获得一致的安全与数据所有权；若五项全部修复，客户端、API、worker 和数据库团队才有足够明确的兼容契约。

---

# Final Recheck

**Rechecked document revision:** 2026-08-06
**Verdict:** **CHANGES REQUIRED**
**Remaining severity:** 1 critical, 2 high

## Closure status of prior findings

| Previous finding | Status | Recheck note |
| --- | --- | --- |
| Socket.IO 只在握手鉴权 | Substantially closed | AD-3 已明确每个读写事件校验，安全边界成立；主动断开在多实例间如何传播仍未写明，但不会绕过逐事件授权，降为非阻断问题。 |
| Registration ticket 跨 Redis/PG 原子性 | Core issue closed, retry contract still high | AD-14 已将 intent 和账号创建放入同一 PostgreSQL 事务；但已消费 ticket/重复 idempotency key 应返回什么仍未唯一化。 |
| 删除流程双写和状态机 | **Open — critical** | AD-16、AD-17 与 AD-9 仍允许互相冲突的合法实现，详见下文。 |
| 共享墓碑数据形状 | Closed | AD-18 明确每个原账号保留独立墓碑，消息/会话 FK 不改写，消除了全局墓碑实现。 |
| 短信幂等交付取舍 | Delivery choice closed, request identity still high | AD-12 已选择 at-most-once，但 `sms_request_id` 的生成、重放和 OTP 绑定仍可出现不兼容实现。 |

## Remaining critical/high findings

### Critical — 管理员删除提交后到 worker 完成前，账号是否可用仍无唯一答案

AD-9 要求管理员判定后“立即永久删除，无登录”；AD-17 又规定所有清理完成后才能提交 `deleted_at`。同时：

- AD-16 说 `AccountService` 是账号和 session version 的唯一写入入口；
- AD-17 说 worker 是清理步骤唯一写入者，并需要最终提交 `deleted_at`；
- 授权约定只校验 `accounts.status`，未要求检查尚未完成的 admin deletion request。

因此仍能产生两个服从文字但不兼容的实现：

1. 管理接口立即写 `status='deleted'` 和 `deleted_at`，确保无法登录，但违反 AD-17 对完成时间的定义；
2. 管理接口仅创建 deletion request，worker 完成后才写 `status/deleted_at`，符合 AD-17，但清理窗口内 `status='active'`，授权器可能继续放行，违反 AD-9。

**必须收紧：** 管理员删除事务应由 `AccountService` 原子执行：提升 `session_version`、撤销 refresh/push、写 banlist，并把 `accounts.status='deleted'` 作为“已不可登录”的逻辑删除时刻；另设 `deletion_requests.execution_status` 与 `purge_completed_at` 表达异步物理清理完成，禁止用 `deleted_at` 同时表达两件事。worker 只写清理子表和 `purge_completed_at`，不得写账号生命周期。若坚持 `deleted_at` 只在清理完成写入，则必须增加授权器强制查询有效 admin deletion request，并明确该请求在事务提交即拒绝所有 HTTP/Socket 操作。

头像部分也需同步唯一化：当前 AD-17 允许“头像删除任务入队”后完成 deleted，而 retention matrix 要求对象 24 小时内删除。请明确 `purge_completed_at` 是否等待对象存储确认；建议等待确认，超时保持 retryable 状态并告警。

### High — 已消费 registration ticket 与 Idempotency-Key 的重放结果未固定

AD-14 已解决跨存储原子性，但两个实现仍都能合规：

1. 第二次提交已消费 ticket 返回 `401 INVALID_TICKET`；
2. 第二次提交同一 `Idempotency-Key` 返回第一次创建成功的账号/token 对。

移动端在提交成功后丢响应是常见路径。方案 1 会迫使用户重新验证码登录，方案 2 可透明恢复；客户端和服务端若分别按不同假设实现，会形成不可恢复的注册卡点。

**必须收紧：** 定义幂等唯一范围为 `(operation, registration_intent_id, Idempotency-Key)`，保存请求体摘要和第一次已提交响应。相同 key/相同摘要返回同一语义响应；相同 key/不同摘要返回 `409 IDEMPOTENCY_CONFLICT`；已消费 ticket 携带不同 key 返回固定 `409 REGISTRATION_ALREADY_COMPLETED`，不得创建或登录第二个账号。还应明确 token 响应重放是返回原 token 对还是签发新 token 对；建议首次响应加密保存极短时间并原样返回，过期后引导正常短信登录。

### High — `sms_request_id` 没有唯一生成方与重放规则，at-most-once 可被客户端重试绕过

AD-12 固定了首次领取者只调用一次供应商，但未规定 `sms_request_id` 由谁生成。仍可能出现：

1. 服务端每收到一次 HTTP 请求就生成新 ID；客户端网络超时自动重试会得到新 ID并发送第二条短信；
2. 客户端生成并重用 ID；服务端返回第一次结果，不重复发送。

两者都逐字满足“PostgreSQL 先原子把 sms_request_id 标为 dispatching、首次领取者调用”，但短信数量、频控扣减和验证码有效性不兼容。

**必须收紧：** `/api/auth/otp/request` 强制客户端提交 UUID `requestId`，唯一键至少为 `(purpose, phone_hmac, install_id_hmac, request_id)`；相同 ID 重放必须返回同一 `retryAfter/expiresAt`，不得再次扣频控、生成 OTP 或调用供应商。新的用户点击必须生成新 ID，并受 60 秒频控。固定 OTP 与 request row 一一绑定；只有供应商明确 accepted 的 OTP 可验证，`delivery_unknown` 不可验证且不自动重发。

## Non-blocking observation

`session.revoked` 使用“账号专属内部 room”在单 Node 进程内成立，但部署图允许多个 API 实例。若没有 Socket.IO Redis adapter 或等价跨实例 pub/sub，主动断开只能触达本机 socket。由于 AD-3 已规定每事件访问权威 session version，这不会造成越权，但旧设备可能直到下一次事件才感知退出。建议在实现 story 中指定跨实例事件总线；不作为本轮 critical/high 阻断项。

---

# Final Recheck 2

**Rechecked document revision:** 2026-08-06
**Verdict:** **PASS**
**Remaining critical/high:** None

上一轮三个阻断项均已关闭：

- 删除契约已把逻辑删除时刻固定为进入 `executing` 并原子设置 `status=deleted/access_disabled_at/deleted_at`，异步物理清理单独以 `purge_completed_at` 表达；管理员路径在管理事务内立即禁用，不再存在清理窗口继续授权的合法实现。
- 注册完成已固定同一 `Idempotency-Key` 的 token 响应加密保存并在五分钟内精确重放，不同 key 重用已消费 ticket 必须拒绝；移动网络丢响应不会再导致两套相反的服务端语义。
- 短信已固定由服务端生成 `sms_request_id`，客户端 `Idempotency-Key` 映射到该 ID；同 key 重放不重复扣频控或发送，新 key 才是新尝试，at-most-once 语义完整闭合。

本次定向复核未发现仍可构造的 critical/high 级“全部遵守 AD 却互不兼容”实现。此前记录的跨实例 Socket 主动断开传播属于实现细化；逐事件权威校验已保证安全，因此不影响 PASS。

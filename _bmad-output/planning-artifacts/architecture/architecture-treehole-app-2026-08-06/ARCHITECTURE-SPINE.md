---
name: 'treehole-app 账号体系'
type: architecture-spine
purpose: build-substrate
altitude: feature
paradigm: '模块化单体 + 六边形边界'
scope: '可上线账号体系：认证、单会话、匿名社区身份、安全、注销与管理员删除'
status: final
created: '2026-08-06'
updated: '2026-08-06'
binds: ['AUTH', 'ACCOUNT', 'IDENTITY', 'CONSENT', 'SESSION', 'SMS', 'DELETION']
sources:
  - '_bmad-output/project-context.md'
  - 'https://help.aliyun.com/zh/sms/developer-reference/sdk-product-overview/'
  - 'https://help.aliyun.com/zh/sms/developer-reference/api-dysmsapi-2017-05-25-sendsms'
  - 'https://redis.io/docs/latest/develop/use-cases/rate-limiter/'
  - 'https://docs.expo.dev/versions/v57.0.0/sdk/securestore/'
  - 'https://nodejs.org/en/about/previous-releases'
companions:
  - 'reviews/review-rubric-security.md'
  - 'reviews/review-current-tech.md'
  - 'reviews/review-adversarial.md'
---

# Architecture Spine — treehole-app 账号体系

## Design Paradigm

保持现有 Expo 客户端、Express 服务端和 PostgreSQL 的模块化单体结构，在服务端新增 `account` 领域模块。HTTP 与 Socket.IO 是入站适配器，PostgreSQL、Redis、阿里云短信和密钥服务是出站适配器；领域服务只依赖端口接口，不直接依赖供应商 SDK。

```mermaid
flowchart LR
  APP[Expo App] --> HTTP[HTTP adapter]
  APP --> WS[Socket.IO adapter]
  HTTP --> ACCOUNT[Account application service]
  WS --> AUTHZ[Shared session authorizer]
  AUTHZ --> ACCOUNT
  ACCOUNT --> REPO[Account repositories]
  ACCOUNT --> SMS[SmsGateway]
  ACCOUNT --> OTP[OtpStore and RateLimiter]
  ACCOUNT --> JOBS[Deletion job]
  REPO --> PG[(PostgreSQL)]
  SMS --> ALI[Aliyun SMS V2 SDK]
  OTP --> REDIS[(Redis)]
  JOBS --> PG
  JOBS --> MEDIA[Avatar storage]
```

依赖只能从适配器指向应用服务、从应用服务指向领域端口；供应商 SDK 不得进入路由、中间件或领域实体。

## Invariants & Rules

### AD-1 — 真实账号与公开社区身份一一对应 [ADOPTED]

- **Binds:** ACCOUNT, IDENTITY, all public DTOs
- **Prevents:** 手机号泄露、一个账号养多个社区身份、身份和资产归属漂移
- **Rule:** `accounts` 与 `community_profiles` 必须以不可变内部 `account_id` 一一对应；手机号、安全状态、金币与业务数据归账号所有，昵称、头像、简介、城市归公开资料所有；公开 DTO 永不返回手机号字段。

### AD-2 — 正式认证仅使用短信验证码 [ADOPTED]

- **Binds:** AUTH, SMS
- **Prevents:** 密码存储分叉、生产环境误开演示后门
- **Rule:** 生产登录和敏感操作只接受阿里云短信验证码；本地和测试环境可使用随机、短时、一次性的开发验证码，禁止固定万能验证码；生产检测到开发验证码网关必须启动失败。

### AD-3 — 每账号仅有一个有效会话 [ADOPTED]

- **Binds:** SESSION, HTTP, Socket.IO
- **Prevents:** 多设备会话管理复杂度、旧设备继续操作
- **Rule:** 每次短信登录、手机号换绑、注销或管理员删除均原子提升 `accounts.session_version`；HTTP 每个请求、Socket.IO 每个读写事件都必须比对 token 声明和当前版本，不能只在握手时验证。版本提升后通过账号专属内部 room 广播 `session.revoked` 并主动断开旧 socket；广播只是加速，逐事件校验才是安全边界。Refresh 必须 `SELECT ... FOR UPDATE` 锁定唯一会话并在单事务 compare-and-rotate；客户端对刷新做 single-flight，并携带 `refresh_request_id`，同一请求的加密结果最多缓存 60 秒供网络重试，其他旧 token 重用才触发全会话撤销。

### AD-4 — 手机号是可变凭证 [ADOPTED]

- **Binds:** ACCOUNT, AUTH
- **Prevents:** 换号导致新账号或资产迁移不完整
- **Rule:** `account_id` 永不随手机号变化；自助换绑必须依次验证当前号码与未占用的新号码，并在同一事务更新凭证、写安全审计、提升会话版本；旧号码不可用只能人工处理，聊天正文不得作为身份材料。

### AD-5 — 注销后保留对方已收到的聊天 [ADOPTED]

- **Binds:** DELETION, MESSAGE, CONVERSATION
- **Prevents:** 删除账号破坏对方聊天记录、残留资料继续识别已注销用户
- **Rule:** 永久删除后，已投递消息正文保留并归属不可登录墓碑账号；资料统一投影为“已注销用户”和默认头像，会话永久只读；手机号、昵称、头像、简介及未被接收的树洞不得保留。

### AD-6 — 用户注销具有七天冷静期 [ADOPTED]

- **Binds:** DELETION, SESSION
- **Prevents:** 误删不可恢复、冷静期内继续使用社区能力、用同手机号复活旧账号
- **Rule:** 申请注销即进入 `pending_deletion`、提升会话版本并冻结全部业务能力；七天内仅允许原手机号验证后取消；期满由幂等任务永久删除。原手机号日后注册必须生成全新 `account_id`，不得关联历史数据。

### AD-7 — Access JWT 与轮换 Refresh Token 分工 [ADOPTED]

- **Binds:** SESSION, client secure storage
- **Prevents:** 长寿命 JWT 无法撤销、Refresh Token 泄露后长期重放
- **Rule:** Access Token 是 15 分钟、RS256 签名的 JWT，必须校验 `iss=treehole-api`、`aud=treehole-app`、`typ=access`、`sub`、`session_version`、`iat`、`exp`、`jti` 和 `kid`；公钥按 `kid` 保留到旧 token 全部过期。Refresh Token 是高熵不透明随机串，30 天滚动、180 天绝对上限，每次刷新轮换。服务端只保存 Refresh Token 哈希；客户端只存 Expo SecureStore且不得把它当会话事实源；检测已轮换 token 被再次使用时提升 `session_version` 并撤销全部 refresh session。

### AD-8 — 手机号和验证码最小化存储 [ADOPTED]

- **Binds:** AUTH, SMS, DATA
- **Prevents:** 数据库或日志泄露可读手机号和验证码
- **Rule:** 中国大陆手机号规范为 `+86` E.164；PostgreSQL 只保存用于唯一查询的版本化 keyed-HMAC 与用于人工流程的加密密文。HMAC 轮换必须经历“旧版可读 + 新版回填 + 双版本查重/查封禁 + 原子切换唯一写版本 + 旧版退役”，所有注册和换绑在切换期间查询全部可读版本，禁止直接替换密钥。验证码为六位、五分钟有效、成功即消费、五次错误即作废；Redis 只保存 `HMAC-SHA-256(otp_secret, purpose + phone_hmac + nonce + code)`、nonce、尝试次数与 TTL，禁止无密钥普通哈希；页面和日志只显示脱敏号码。

### AD-9 — 生命周期只有 active、pending_deletion、deleted [ADOPTED]

- **Binds:** ACCOUNT, DELETION, ADMIN
- **Prevents:** 封禁、冻结、申诉等状态在各模块产生不同解释
- **Rule:** 用户注销通过冷静期进入 `deleted`；管理员判定后立即永久删除，无冷静期、登录、原因页或申诉。管理员删除须把手机号 HMAC 写入永久封禁表并写不含聊天正文的管理员审计。

### AD-10 — 仅收集成年声明和协议证据 [ADOPTED]

- **Binds:** CONSENT, AUTH
- **Prevents:** 未成年人进入、无证据地接受协议、额外收集身份证或出生日期
- **Rule:** 注册必须分别记录已满 18 周岁、用户协议、隐私政策和社区规范的版本、时间与来源，不收集身份证和出生日期；任一要求重新确认的重大版本未接受时，服务端除会话与协议接口外均返回 `AGREEMENT_REQUIRED`。

### AD-11 — 社区身份不可搜索且没有公开账号 ID [ADOPTED]

- **Binds:** IDENTITY, public APIs
- **Prevents:** 昵称被当作唯一用户名、用户枚举、好友体系蔓延
- **Rule:** 昵称允许重复并首次随机生成；不提供用户搜索、通讯录匹配、好友关系或任何全局用户 UUID；数据库账号主键不得进入公开 API。举报、屏蔽等需要指向对方的操作只接收按会话派生且不可跨会话关联的 `participant_ref`，服务端再解析并授权，禁止返回稳定的全局账号标识。

### AD-12 — 短信发送通过可替换网关实现 [ADOPTED]

- **Binds:** SMS, all environments
- **Prevents:** 业务层绑定供应商 SDK、短信资质未完成阻塞开发、开发验证码误入生产
- **Rule:** 业务层只依赖 `SmsGateway`。短信资质完成前，本地与测试环境使用 DevelopmentSmsGateway 生成随机六位验证码并在受控开发界面显示；不得使用固定万能验证码。生产必须配置阿里云短信 V2 SDK，缺少生产网关或启用开发网关时拒绝启动。阿里云 SendSms 采用 at-most-once：PostgreSQL 先原子把 `sms_request_id` 标为 `dispatching`，只有首次领取者可调用供应商；调用超时或进程崩溃时不自动重发，用户在 60 秒后重新申请。

### AD-13 — 短信频控集中且原子 [ADOPTED]

- **Binds:** SMS, Redis
- **Prevents:** 多实例绕过频控、短信轰炸、登录接口枚举账号
- **Rule:** 同一手机号 60 秒一次、每小时 5 次、每天 10 次；同一 IP 每小时 20 次；同一安装实例每天 10 次。服务端在通过限流后生成 `sms_request_id`，客户端 `Idempotency-Key` 只映射到该服务端 ID；同一 key 重放返回原状态且不重复扣频控，新 key 才计一次发送尝试，供应商失败也不退还额度。所有计数以 Redis 原子脚本执行并设置 TTL；Redis 不可用时验证码申请与验证一律 fail-closed，不得退化为进程内计数。超限和登录响应不得泄露号码是否注册，安全日志不得含完整手机号或验证码。

### AD-14 — 短信登录与首次注册共用入口 [ADOPTED]

- **Binds:** AUTH, ACCOUNT, CONSENT
- **Prevents:** 验证码通过即创建脏账号、独立注册/登录接口泄露账号存在性
- **Rule:** 验证成功后，已有账号直接创建唯一会话；新号码在 PostgreSQL 创建十分钟有效的 `registration_intent`，客户端只得到对应的高熵不透明 ticket。完成注册时锁定 intent 行，在创建账号、随机资料、双币钱包、初始账本和协议记录的同一事务中标记已消费；同一 `Idempotency-Key` 的 token 响应用独立响应密钥加密后最多保留 5 分钟用于精确重放，不同 key 重用已消费 ticket 必须拒绝。Redis 不承担注册 ticket 的持久真相。

### AD-15 — 演示数据不进入生产 [ADOPTED]

- **Binds:** MIGRATION, ENVIRONMENTS
- **Prevents:** 测试账号、固定验证码和测试聊天污染生产
- **Rule:** 结构迁移必须兼容并保留开发库现有演示数据；生产从空数据库创建，禁止导入本地演示数据。部署检查必须阻止 DevelopmentSmsGateway、返回 `debug_code` 的接口行为或开发密钥出现在生产配置。

### AD-16 — 账号写入只有一个事务所有者

- **Binds:** ACCOUNT, SESSION, CONSENT, WALLET, DELETION
- **Prevents:** 路由、后台任务和业务模块分别修改账号造成半完成状态
- **Rule:** `AccountService` 是账号、手机号凭证、会话版本和协议接受状态的唯一写入入口；注册、换绑、取消注销、管理员删除在 PostgreSQL 事务中完成。换绑、注销恢复与注册均使用 PostgreSQL operation intent：完成操作时锁定 intent 并在同一状态事务中消费，客户端票据只是其不透明索引。Redis、短信和头像删除通过事务内 outbox 记录驱动，禁止持有数据库事务等待外部服务。

### AD-17 — 永久删除任务必须可重试且可证明完成

- **Binds:** DELETION, OPERATIONS
- **Prevents:** 服务重启留下半删除账号、重复任务误删其他数据
- **Rule:** 删除任务以 `account_id + deletion_generation` 唯一。取消注销与 worker 领取任务必须锁定同一 `deletion_requests` 行：只有 `scheduled` 可取消，worker 原子认领为 `executing` 后不可恢复，但此时仍未承诺永久删除。worker 必须先把签名删除命令持久化到独立 deletion ledger，确认成功后才能在主库事务中设置 `accounts.status=deleted`、`access_disabled_at` 和 `deleted_at`；然后执行物理清理。管理员删除同样先持久化 ledger 命令，再提交主库禁用事务，接口只有两者均确认后才返回成功；若 ledger 成功而主库失败，对账 worker 必须依据 ledger 最终完成删除。`AccountService` 只创建/取消/禁用请求，worker 是物理清理步骤唯一写入者；物理清理完成只设置 `purge_completed_at`，不得重新解释 `deleted_at`。失败进入退避重试和告警队列。

### AD-18 — 墓碑账号保持一对一历史归属

- **Binds:** MESSAGE, CONVERSATION, DELETION
- **Prevents:** 所有已注销用户共用一个账号导致参与者关系、举报和历史消息串线
- **Rule:** 永久删除保留原 `accounts.id` 行作为不可登录且无凭证的独立墓碑，消息与会话外键不改写、不共享墓碑；`community_profiles` 原行只保留同一 `account_id` 和统一墓碑投影，任何接口都不得从墓碑反查过去资料。

### AD-19 — 管理员删除使用独立授权边界

- **Binds:** ADMIN, DELETION
- **Prevents:** 普通用户 token 调用删除接口、后台误操作无法追责
- **Rule:** 管理员删除只接受独立 admin session，要求删除权限、近期重新认证、目标确认和 `Idempotency-Key`；用户 Access Token 永远不能访问管理路由。审计必须记录管理员、目标内部 ID、规则代码、请求 ID 和时间，但不记录聊天正文。

## Consistency Conventions

| Concern | Convention |
| --- | --- |
| 内部 ID | PostgreSQL 账号使用 bigint 且永不出现在客户端；帖子、会话、消息等资源使用各自 UUID；针对用户的操作使用会话范围 `participant_ref`，不存在全局公开用户 UUID |
| 时间 | PostgreSQL `timestamptz`，API 使用 UTC ISO-8601；冷静期截止时间由服务端数据库时钟决定 |
| API | `/api/auth/*` 不要求 Access Token；`/api/account/*` 要求统一 session authorizer；错误体沿用 `{code,message,fieldErrors}` |
| 幂等 | 注册完成、换绑完成、注销、取消注销和管理员删除必须携带 `Idempotency-Key`，沿用现有 `idempotency_keys` 机制 |
| 事务 | PostgreSQL 是账号持久状态唯一事实源；Redis 只保存短生命周期验证码、票据和限流计数，不保存账号真相 |
| 事件 | 事务 outbox 事件采用过去式 `account.registered.v1`、`account.deletion_requested.v1`、`account.deleted.v1`；消费者按 event id 幂等 |
| 密钥 | JWT、手机号 HMAC、手机号加密和阿里云 RAM 凭证分别使用独立密钥；只从运行环境密钥管理注入，日志和仓库禁止出现密钥 |
| 授权 | HTTP 每请求与 Socket.IO 每事件共用同一 `authorizeSession`，并验证 `account_id`、`session_version`、`status`、协议版本 |
| 可观测性 | 记录 request id、内部 account id、结果码、耗时；手机号仅记录 HMAC 的短前缀，禁止聊天正文、验证码、token 和手机号密文进入日志 |

## Stack

| Name | Version | Adoption |
| --- | --- | --- |
| Node.js | 24.18.1 | Target production Active LTS; pin image digest and apply patched LTS updates monthly; local 22.22.0 must upgrade before release |
| Expo SDK | 57.0.10 | Existing |
| React Native | 0.86.2 | Existing |
| Express | 5.2.1 | Existing |
| Socket.IO / client | 4.8.3 | Existing |
| PostgreSQL client `pg` | 8.22.0 | Existing |
| `jsonwebtoken` | 9.0.3 | Existing |
| Expo SecureStore | 57.0.1 | Existing |
| Redis server | 8.2.1 | Target; local version reality-checked |
| Node Redis client | 6.2.0 | Target; pin when added |
| Aliyun Dysmsapi SDK | 4.6.0 | Target; pin when added |
| Aliyun SMS API | 2017-05-25 | Target API; current official domestic SMS API identifier |

## Structural Seed

```text
server/src/account/
  domain/             # account state rules and value objects
  application/        # AccountService use cases and ports
  adapters/http/      # auth/account routes and validation
  adapters/socket/    # shared Socket.IO authorization
  adapters/postgres/  # repositories, migrations and outbox
  adapters/redis/     # OTP, registration ticket and rate limiter
  adapters/aliyun/    # SmsGateway implementation only
  workers/            # outbox relay and deletion executor
src/features/auth/    # phone, OTP, first-registration screens
src/session/          # SecureStore token lifecycle and forced logout
src/features/profile/ # public community profile editing
```

```mermaid
erDiagram
  ACCOUNTS ||--|| PHONE_CREDENTIALS : authenticates_with
  ACCOUNTS ||--|| COMMUNITY_PROFILES : presents_as
  ACCOUNTS ||--o{ REFRESH_SESSIONS : owns
  ACCOUNTS ||--o{ CONSENT_ACCEPTANCES : accepts
  REGISTRATION_INTENTS o|--o| ACCOUNTS : creates
  ACCOUNTS ||--o{ ACCOUNT_SECURITY_EVENTS : produces
  ACCOUNTS ||--o| DELETION_REQUESTS : requests
  ACCOUNTS ||--o{ OUTBOX_EVENTS : emits
  ACCOUNTS ||--|| COIN_WALLETS : owns
  ACCOUNTS ||--o{ POSTS_V2 : creates
  ACCOUNTS ||--o{ CONVERSATION_PARTICIPANTS : joins
  ACCOUNTS ||--o{ MESSAGES : sends
  ADMIN_USERS ||--o{ ADMIN_AUDIT_LOGS : performs
  PHONE_BANLIST ||--o{ ADMIN_AUDIT_LOGS : evidenced_by
```

核心新增表边界：

- `accounts`: `id`, `status`, `session_version`, `created_at`, `access_disabled_at`, `deleted_at`, `purge_completed_at`；不设置 public UUID。
- `phone_credentials`: `account_id`, `phone_hmac`, `phone_hmac_key_version`, `phone_ciphertext`, `cipher_key_version`, `changed_at`；`phone_hmac` 唯一。
- `refresh_sessions`: 单账号最多一条活跃记录，保存 token hash、签发/滚动/绝对过期时间和撤销原因。
- `registration_intents`: ticket hash、手机号加密/HMAC、安装实例、过期/消费时间；与账号创建在一个事务内消费。
- `consent_acceptances`: 每类协议、版本、接受时间、来源与声明证据唯一记录。
- `deletion_requests`: 申请时间、到期时间、generation、`scheduled/executing/completed`、取消/完成时间和逐步清理状态。
- `phone_banlist`: 仅管理员删除写入的版本化手机号 HMAC、审计引用与创建时间。
- `account_security_events`: 登录、刷新重放、换绑、注销等不含敏感正文的审计事件。
- `outbox_events`: 外部副作用与实时失效通知的可靠交付记录。

## HTTP Contract Seed

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| POST | `/api/auth/otp/request` | none | 发验证码；统一响应，不暴露注册状态 |
| POST | `/api/auth/otp/verify` | none | 验证后返回会话或 `registration_ticket` |
| POST | `/api/auth/register/complete` | registration ticket | 原子创建账号、资料、协议与钱包 |
| POST | `/api/auth/refresh` | refresh token | 轮换 refresh token，返回新 token 对 |
| POST | `/api/auth/logout` | access token | 提升 session version 并撤销 refresh session |
| POST | `/api/account/phone-change/current/request` | access token | 当前手机号敏感操作验证 |
| POST | `/api/account/phone-change/new/request` | change ticket | 新手机号验证 |
| POST | `/api/account/phone-change/complete` | change ticket | 原子换绑并强制重新登录 |
| POST | `/api/account/deletion/request` | access + fresh OTP | 进入七天冷静期并退出 |
| POST | `/api/account/deletion/cancel` | recovery OTP | 冷静期内恢复原账号 |
| GET | `/api/account/status` | restricted ticket | 仅供冷静期恢复流程读取最小状态 |

`/api/auth/otp/verify` 的 HTTP 状态和耗时需要尽量统一；客户端可依据返回的下一步类型导航，但不得存在独立“手机号是否注册”接口。所有票据都绑定手机号 HMAC、用途、安装实例、nonce 与过期时间，且一次性消费。

## Deployment & Operations

```mermaid
flowchart TB
  subgraph DEV[local development]
    DEVAPP[Expo dev client] --> DEVAPI[Node API]
    DEVAPI --> DEVPG[(PostgreSQL)]
    DEVAPI --> DEVR[(Redis 8.2)]
  end
  subgraph PROD[production]
    LB[HTTPS load balancer] --> API1[Node API instance]
    LB --> API2[Node API instance]
    API1 --> PG[(Managed PostgreSQL)]
    API2 --> PG
    API1 --> R[(Managed Redis)]
    API2 --> R
    WORKER[Account worker] --> PG
    WORKER --> MEDIA[Object storage]
  end
  DEVAPI --> SMS[Aliyun SMS]
  API1 --> SMS
  API2 --> SMS
```

- 本地、测试使用 DevelopmentSmsGateway；生产使用阿里云短信。三类环境分别使用独立 PostgreSQL、Redis 和密钥，生产响应永不包含验证码。
- API 可水平扩容；会话真实性来自 PostgreSQL，验证码与频控来自共享 Redis，不允许进程内状态承担一致性。
- 删除 worker 只允许单个任务领取者通过 `FOR UPDATE SKIP LOCKED` 或等价租约执行；积压、连续失败、短信错误率、刷新重放和异常频控必须告警。
- PostgreSQL 备份属于恢复能力，但永久删除后必须通过备份保留策略自然过期；禁止从备份单独恢复已删除用户到在线系统。
- deletion ledger 位于与主 PostgreSQL 独立的、启用版本锁和跨可用区复制的加密对象存储，只追加签名删除命令：`account_id`、generation、requested/deletion time 及管理员删除时的版本化 ban HMAC，不含手机号密文。系统必须遵守 `ledger confirmed → primary DB deleted → physical purge` 顺序；禁止先在主库承诺 `deleted` 再补写 ledger。在线库恢复备份后必须先载入并重放 ledger，完成再次墓碑化/清理并核对水位后才能开放流量；备份保留 30 天，到期销毁。

### Data Retention Matrix

| Data | Retention / deletion rule |
| --- | --- |
| OTP hash and rate counters | Redis TTL：验证码 5 分钟，频控按 60 秒/小时/天窗口自动过期 |
| Registration/change/recovery intents | 消费或过期 24 小时后清除手机号密文与 HMAC，保留不含 PII 的结果计数 |
| Refresh token hash and push token | 注销申请或管理员删除时立即撤销/清除 |
| Nickname, bio, city and avatar | 永久删除执行时墓碑化；头像对象删除任务须在 24 小时内完成并告警 |
| Coin wallets and ledgers | 删除时余额归零、停止发放；虚拟币流水去标识后保留 180 天再聚合清除；未来真实购买凭证另按支付合规设计 |
| Consent acceptances | 删除时去除手机号关联，仅按墓碑账号保留 3 年用于证明协议版本，之后清除 |
| Unopened posts and drafts | 永久删除执行时清除；已投递聊天按 AD-5/AD-18 保留 |
| Delivered text/image messages | 对方聊天记录内保留；发送者投影墓碑化；聊天图片对象随被保留消息保留，未来会话删除策略另行设计 |
| Account security events | 180 天后清除；不得包含手机号、token、验证码或聊天正文 |
| Application logs and metrics | 日志 30 天、聚合指标 180 天；两者均不得包含手机号、token、验证码或聊天正文 |
| Admin deletion audit and phone ban HMAC | 永久保留，限管理员安全审计用途 |
| Outbox payload | 成功投递 30 天后清除；payload 禁止携带手机号明文或聊天正文 |
| Database backups | 30 天滚动过期；恢复后必须先重放 deletion ledger 才能开放流量 |

## Capability → Architecture Map

| Capability / Area | Lives in | Governed by |
| --- | --- | --- |
| 短信登录/注册 | `account/application`, Redis, Aliyun adapter | AD-2, AD-8, AD-12, AD-13, AD-14 |
| 单会话与 token 刷新 | `src/session`, session authorizer, refresh repository | AD-3, AD-7 |
| 匿名社区身份 | community profile repository and DTOs | AD-1, AD-11 |
| 成年与协议确认 | consent repository and middleware | AD-10, AD-14 |
| 手机号换绑 | AccountService transaction | AD-4, AD-16 |
| 用户注销 | AccountService + deletion worker | AD-5, AD-6, AD-17 |
| 管理员删除 | admin adapter + deletion worker + banlist | AD-5, AD-9, AD-17, AD-19 |
| 演示数据迁移 | PostgreSQL migrations and deploy checks | AD-15 |

## Migration Sequence

1. 维护窗口内把 `app_users` 重命名为 `accounts`，保留原 bigint 主键，使 PostgreSQL 自动维护现有外键目标；立即创建可自动更新且暴露原列形状的兼容视图 `app_users`，旧代码在切换窗口继续工作。增加 `session_version/status`，创建以同一主键一一对应的 `community_profiles`，先复制资料字段并保持兼容读写，不立即删旧列。
2. 为现有开发用户回填社区资料和协议；现有钱包、树洞、会话和消息继续引用未变化的账号主键。旧 `active` 映射为 `active`，旧 `suspended` 仅在开发库映射为无凭证 `deleted` 墓碑且不写生产 banlist；旧 JWT epoch 在兼容窗口内映射到 session version。
3. 上线新验证码、注册、刷新接口和客户端 SecureStore token 对；HTTP 与 Socket.IO 切到共享授权器。
4. 一次发布内切换所有 SQL 到 `accounts/community_profiles`，完成双读校验后停止签发旧 JWT；等待旧 Access Token 最长 15 分钟自然失效，再移除 `app_users` 兼容视图。
5. 启用注销 worker、管理员删除和 outbox；演练重试、备份恢复边界与告警。
6. 对关键表逐项校验行数、外键、钱包余额和会话参与者，再删除明文手机号与旧资料/登录字段；迁移脚本在生产空库副本与开发有数据库分别验证，并提供只向前修复迁移而非破坏性回滚。

## Deferred

- 旧手机号不可用的人工换绑后台流程、审核材料和权限分级另做管理后台设计；本架构只规定不得读取聊天正文。
- 手机号 HMAC/加密密钥具体托管产品与轮换周期在部署架构中选定；接口必须支持 key version，不能先写死单密钥。
- 短信回执消费、模板审批和费用告警属于上线运维清单，不改变账号领域边界。
- 不在 P0 建设多短信供应商、设备管理、好友关系、用户搜索、账号申诉或身份证实名认证。

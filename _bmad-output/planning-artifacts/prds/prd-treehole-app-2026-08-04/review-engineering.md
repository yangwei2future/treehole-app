# Engineering Review — treehole-app 页面交互重设计

- **评审对象：** `prd.md`、`addendum.md`
- **代码基线：** `main`，约 524 行应用/服务端 JavaScript；7 个 screen、1 个 API service、1 个 134 行 Express 单文件服务
- **评审日期：** 2026-08-04
- **Verdict：** **HOLD — PRD 方向成立，但不能按当前文本直接进入完整开发。** 先完成领域状态机/API 契约、数据库基线 migration、金币规则和可量化验收口径，再将 MVP 切为可运行的纵向切片。若跳过这些门禁，最高风险不是 UI 返工，而是重复扣币、越权聊天、邀请/会话孤儿数据和无法复现的数据库状态。

## 1. 总体判断

这份 PRD 在产品意图、用户旅程、非目标、安全方向和页面状态覆盖上明显优于现有实现；它也准确识别了当前项目的多数关键技术债：token 仅驻留内存、API 基址硬编码、聊天归属硬编码、请求竞态、对象级授权缺失、数据库写入缺少幂等和迁移等。

但它把任务称为“页面交互重设计”，实际范围已升级为一次**全栈领域模型重构**：现有流程是“捞取扣币 → 另一个请求立即创建会话”，PRD 改为“原子捞取并创建倾听邀请 → 投递者接受 → 才创建会话”。该变化需要新状态机、新表/约束、新 API、历史数据迁移、拒绝/超时/退款语义、授权规则和并发测试。当前文档尚未把这些决策固定到足以支撑 UX、架构和 story 拆分的程度。

工程上建议把本 PRD 视为目标态 PRD，而不是一个单 sprint 的 UI 改版说明。

## 2. 关键发现

### [Critical] F1 — 核心“捞取 → 邀请 → 接受 → 会话”状态机未闭合

**证据**

- PRD FR-12 要求扣币、占位、捞取和邀请原子完成，且只有接受后才创建会话。
- 现有 `PostScreen.js:17-20` 顺序调用 `POST /posts/:id/fish` 和 `POST /conversations`；前者提交成功、后者失败时会留下已扣币但无会话的状态。
- 现有 `server/src/index.js:64-81` 只完成扣 1 金币、增加 `fished_count`、插入 `fishes` 和账本；`server/src/index.js:83-91` 随后在另一条非事务路由直接建会话和首条消息。
- 仓库不存在 invitation 模型、接受/拒绝 API、唯一会话约束或状态迁移定义。

**缺失决策**

1. 邀请状态至少需要 `pending / accepted / rejected / expired / cancelled` 中哪些状态，以及允许的迁移。
2. 拒绝、超时、帖子下架、投递者屏蔽邀请者时：是否退币、何时释放名额、账本记录什么。
3. `max_fishers` 约束的是“已创建邀请”“待处理 + 已接受”“仅已接受”，还是终身累计。
4. 接受请求重复、并发接受多个邀请、同一捞取者重复请求时的确定结果。
5. 首条回应属于 invitation 还是 message；接受后是否复制/引用进 conversation。

**工程门禁**

在架构和 story 拆分前，补一张状态转换表和失败补偿表，并固定一个原子端点（例如 `POST /posts/:id/invitations`）及接受/拒绝端点。每个写端点需定义对象授权、幂等键、HTTP/业务码、重放响应和事务边界。

### [Critical] F2 — 金币与回应人数规则自相容性不足，无法实现 FR-8/FR-12

**证据**

- PRD FR-8 说投递者选择回应人数时看到“真实成本与余额影响”，余额不足不得创建内容；但没有成本公式、可选范围或余额扣减时点。
- 现有 UI `PostScreen.js:29-30` 暗示每增加 1 人花 5 金币，但没有上限；现有 `POST /api/posts` 完全不校验范围，也不扣币。
- 现有捞取固定扣 1 金币（`server/src/index.js:72-77`），与投递扩容成本是两种不同费用；PRD 未明确两者是否都保留。
- PRD FR-12 仅说明拒绝“不再继续扣费”，没有说明已扣捞取费是否退回。

**影响**

数据库事务、账本类型、UI 价格预览、余额不足验收和并发测试都依赖这些规则。现在任何实现都会把产品假设写死进代码。

**工程门禁**

固定：`max_fishers` 的允许值、基础免费名额、扩容价格函数、捞取费用、扣款主体、拒绝/过期退款规则、每日刷新是“重置余额”还是“发放增量”。所有价格应由服务端返回规则快照，客户端只展示，不自行计算权威结果。

### [High] F3 — 没有数据库 schema/migration，brownfield 无法可靠启动或迁移

**证据**

- 仓库中没有 `.sql`、schema 或 migration 文件；服务端却直接依赖 `users`、`posts`、`fishes`、`coin_ledger`、`conversations`、`messages`、`reports`。
- PRD 新增 topic、response preference、invitation、block、moderation、idempotency 和 read/unread 等数据能力，却未列出历史字段兼容或回填策略。
- `start.sh` 只启动 PostgreSQL 和 Node，不建库、不迁移、不构建 `dist/`；一个干净环境无法复现。
- 当前工作区尚未安装依赖，`npm ls --depth=0` 对所有根依赖报告 `UNMET DEPENDENCY`；`server/package.json` 又声明另一套无 lockfile 的 Express 4 / bcryptjs 2 依赖边界。

**所需最小数据基线**

- 可重复执行的 migration runner 与 `001_baseline`（现有 7 张表的真实结构、外键、索引、默认值）。
- 增量 migration：`posts.topic`、`posts.response_preference`、内容治理状态；`invitations`（或明确升级 `fishes`）；`blocks`；会话/消息游标与未读所需字段；幂等唯一键。
- 至少这些唯一/检查约束：同用户同帖子有效邀请唯一、每邀请最多一个会话、`max_fishers` 范围、余额/金额语义、`client_message_id` 或 request id 唯一、block pair 唯一。
- migration 的回滚或前滚修复策略，以及现有 `fishes.status='已回复'` 数据如何映射到新状态。

**建议**

把“可从空数据库一条命令启动 + seed 两个演示用户/帖子”设为 Phase 0 验收；否则后续所有 UI 和 API 验证都不可重复。

### [High] F4 — 安全需求方向正确，但验收条件没有形成可执行授权矩阵

**证据**

- PRD FR-20 要求帖子、会话、消息、举报、金币都做对象级授权；FR-16 要求屏蔽立即切断互动。
- 当前消息读取/发送接口只认证 token，不校验请求用户是否属于会话（`server/src/index.js:98-108`）；任意登录用户知道 conversation ID 即可读写。
- 当前 `POST /conversations` 不验证调用者是否已有效捞取、不阻止自己帖子、不防重复会话。
- 当前 `/reports` 接受任意 `target_type/target_id/reason`，无目标存在性、可举报类型、重复举报或速率限制校验。
- PRD §10 仍把“屏蔽是否隐藏历史会话”列为开放问题，但 FR-16 同时把屏蔽管理纳入 MVP；这会影响读取过滤、UI、数据保留和测试预期。

**需要补齐的授权矩阵**

按资源 × 动作列出：谁可 list/read/create/update/accept/reject/send/report/block/exit；资源不存在与无权访问是否统一返回 404（更符合“不泄露存在性”）还是稳定 403/业务码。PRD 当前写“403/业务码，不泄露资源是否存在”存在实现张力：单独返回 403 往往已经泄露 ID 存在，应固定一种策略。

**测试门槛**

至少使用 A（作者）、B（邀请者）、C（旁观者）三个用户，覆盖 C 读取/发消息/接受邀请、A 捞自己的帖子、B 重复捞取、block 后双方发送、被下架内容读取等负向集成测试。

### [High] F5 — MVP 是全产品重建，规模不适合作为首个“可运行成果”

**证据**

- 22 个 FR 同时覆盖认证恢复、年龄/条款、设计系统、三平台导航、发现与竞态、投递安全提示、金币计费、原子邀请状态机、聊天分页/发送状态、举报/屏蔽、资料编辑、金币明细、限流/CORS/JWT、危机资源。
- 现有代码只有约 524 行，无测试框架、无 lint、无 migration、无服务层/数据层分离；后端全部集中在 134 行单文件。
- PRD §7 把 iOS、Android、Web 全流程兼容与全部状态验证同时放入 MVP；这会使平台铺面和安全后端重构互相阻塞。

**建议的 MVP 切片**

1. **Phase 0 — 可复现与安全基线：** 依赖边界、Node 22 声明、数据库 baseline migration/seed、服务端 app/listen 分离、环境化 API、token 恢复/401/退出、对象级会话授权、最小自动化集成测试。
2. **Phase 1 — 核心纵向旅程：** 发现 → 投递 → 原子邀请 → 接受/拒绝 → 会话 → 发送/重试，固定金币语义；iOS/Android 优先，Web 做基本兼容。包含最小举报 + block send/read enforcement。
3. **Phase 2 — 体验完整度：** 主题/属性筛选、资料编辑、账本明细、分页/未读、危机地区化、Web linking、全状态视觉统一和跨平台深度验证。

若业务坚持一次性交付，至少应按上述顺序拆 epics，并将每个阶段保持可启动、可迁移、可冒烟，而不是先铺完所有页面再补服务端正确性。

### [High] F6 — 多项验收文案不可确定判定，成功指标也缺少测量协议

以下短语不能直接变成自动化断言或一致的手工验收：

- FR-7：“高风险内容”“可解释的柔性提示或阻断”——需要规则来源、分级、具体结果；同时 addendum 明确不宣称 AI 自动保障，工程上不能凭空实现可靠内容识别。
- FR-16：“受理结果明确”——是同步回执、状态页还是通知；MVP 又明确没有后台审核工作台和推送。
- FR-21：“足够触控区域”“不滥用系统弹窗”——应定义至少 44×44 pt 或采用平台基线，并列出允许用 modal 的动作。
- FR-22：“适当限流”“地区化专业求助入口”——需按端点定义窗口/阈值/429 契约；MVP 上线地区尚未确认，无法验证地区化资源。
- NFR 性能：“正常网络下 2 秒内展示骨架或有效状态”混合了即时 skeleton 与远程数据 SLA，几乎任何实现都能靠立即显示 skeleton 通过。
- SM-1：“演示测试中至少 90%”没有样本量、参与者画像、任务脚本、失败定义和测量事件；当前又无分析基础设施。
- SM-4 把 FR-1–FR-21 全部映射为跨平台冒烟，范围过宽，且 FR-20 属于服务端安全，不应靠 UI 冒烟证明。

**建议**

为每个 endpoint/页面建立状态矩阵，明确 fixture、动作、期望 UI、期望 HTTP/业务码、DB 不变量；性能拆成“首个反馈 ≤100 ms（本地状态）”与 API p95 目标；SM-1 明确样本与任务协议，或降级为发布后指标而非当前工程验收。

## 3. Brownfield 准确性审查

| PRD/上下文判断 | 与代码一致性 | 工程备注 |
|---|---|---|
| 已有三标签、发现/消息/我的 | 准确 | 现有首标签路由名和标签是“Treehole/树洞”，PRD 改为“发现”；需同步 route/linking，而非只改文案。 |
| 现有投递和回复复用 `PostScreen` 的 `mode` | 准确 | PRD 要拆成不同语义是合理 brownfield 改造。 |
| token 需要持久化与启动恢复 | 准确 | 当前 `api.js` 仅模块内变量；App 永远从 Home 开始。 |
| 年龄确认需要恢复 | 准确但现状更差 | `GateScreen` 写入 `adult_verified`，没有任何代码读取；当前每次登录都进入 Gate。还需版本化条款同意，而不仅是布尔值。 |
| 聊天归属不能硬编码 | 准确 | 当前用 `sender_id === 999`。服务端登录响应已有 user，可建立单一 session。 |
| 筛选随机/同城/同属性 | 部分准确 | 现有 `random` 实际仍按 `created_at DESC`，并不随机；“同属性”当前仅等于 `gender`。PRD 应固定 MVP 属性集合。 |
| 有举报基础 | 部分准确 | 仅有 API 插入；无 UI、无授权/校验、无 block、无读取路径治理。 |
| 有金币与账本基础 | 部分准确 | 有刷新和明细路由，但刷新非事务/非并发安全；profile 加载后刷新，显示的 `profile.coins` 可能仍是旧值。 |
| 现有会话可演进为邀请后会话 | 不可直接兼容 | 当前 `conversations.users` 是数组，且建会话无授权/唯一约束；需要 schema/migration 设计。 |
| Web 完整兼容 | 尚无证据 | `app.json` 无 linking，API localhost 在部分环境失效；当前仓库无依赖安装和实际平台验证记录。 |

## 4. API 缺口清单

### 4.1 现有端点需强化

- `POST /auth/login`：当前忽略验证码，手机号不校验，JWT 无过期；需要 demo mode 环境隔离、格式校验、稳定错误码、限流。
- `GET/PUT /user/profile`：需要字段白名单、长度/枚举校验、404/401 语义；资料编辑 UI 尚不存在。
- `GET /posts`：查询参数需转整数并限上限；定义真正的 random/finite batch；避免拼接 `NOT IN`；增加 topic/preference/moderation/block 过滤。
- `POST /posts`：校验 text/max/topic/preference、成本与余额、幂等、事务、内容治理结果。
- `POST /coins/refresh`：用事务/锁或单条 upsert 实现同日一次；当前并发可重复记账。
- `GET /conversations/:id/messages`、`POST .../messages`：成员授权、block/exit enforcement、分页游标、输入限制、发送幂等。
- `POST /reports`：目标类型枚举、对象可见性、重复/限流、隐私安全错误。

### 4.2 需要新增或替换的契约

- `GET /posts/:id`：详情及可操作状态，服务端返回 `can_fish`、cost、reason、remaining slots。
- `POST /posts/:id/invitations`：原子扣币/占位/邀请/首条回应；`Idempotency-Key` 必填。
- `GET /invitations?role=recipient&status=pending`：投递者待处理邀请列表。
- `POST /invitations/:id/accept`、`POST /invitations/:id/reject`：事务化状态迁移；重放返回同一结果。
- `POST /users/:id/block`、`DELETE /users/:id/block`、`GET /blocks`：屏蔽与管理；需固定历史可见语义。
- `POST /conversations/:id/exit`（若“退出会话”是持久业务状态，而非仅导航返回）。
- 可选：`GET /config/public` 返回金币、字数、名额、主题、回应偏好和支持地区等公开规则，避免客户端魔法数字漂移。

### 4.3 建议统一响应契约

当前客户端无论 HTTP 状态都直接 `res.json()`，只看 `code`。新契约至少统一：

```json
{
  "code": "INVITATION_ALREADY_EXISTS",
  "message": "你已经回应过这条树洞",
  "data": {},
  "request_id": "..."
}
```

并定义 400/401/403-or-404/409/422/429/500 的使用规则。幂等重放应返回第一次成功的资源 ID；业务冲突使用稳定 code，不解析中文 message。

## 5. 数据模型与迁移缺口

建议架构阶段至少产出以下 ER/约束决策（字段名可调整，语义不可省略）：

- `users`：演示认证标记、条款/年龄确认版本与时间（本地布尔值不足以支撑版本更新）。
- `posts`：topic、response_preference、moderation_status、max_fishers、reserved/accepted 计数语义、cost snapshot。
- `invitations`（优先新表，或明确重构 `fishes`）：post、inviter、recipient、opening_text、status、cost、ledger entry、accepted/rejected/expired timestamps、idempotency key。
- `conversations`：invite_id 唯一、双方成员关系（规范化 membership 表优于数组，至少需有可验证约束）、exit 状态。
- `messages`：client_message_id、delivery status、分页索引 `(conversation_id, created_at, id)`。
- `blocks`：blocker、blocked、created_at，pair 唯一；所有发现/邀请/消息读取和写入路径消费该状态。
- `reports`：目标类型/目标 ID、原因枚举、状态；若多态外键不能由 DB 保证，需要服务层验证。
- `coin_ledger`：余额变化与业务对象关联、唯一业务事件键；每日刷新唯一 `(user_id, refresh_date)`。
- `idempotency_keys`（或各业务表唯一 request key）：user、operation、key、response/resource、expiry。

迁移必须回答：现有 `fishes`、`conversations.users[]`、`messages`、中文状态值如何转换；失败回滚/重跑是否安全；旧客户端在滚动升级期间是否允许访问旧端点。

## 6. 可测试性矩阵与最低验证方案

### 6.1 当前可测试性

- 根目录无 `test` script、无前端测试文件；服务端虽有 `node --test` script，但无测试文件。
- `server/src/index.js` 导入即监听端口，pool 在模块顶层创建，无法轻易注入测试 DB。
- 客户端 fetch/token/timer 与 screen 强耦合；需要先建立可替换边界。
- 当前本地依赖未安装，且数据库 schema 不在仓库中，因此“可运行”目前不能从代码库独立验证。

### 6.2 实施前测试基线

1. 服务端拆出 `createApp({ db, clock, auth })`，端口监听单独入口。
2. 建 migration + test database 生命周期；每个测试隔离事务或重建 schema。
3. Node 原生 test 可先覆盖 API/事务，不必在第一步引入大型框架。
4. 前端选择与 Expo 57 兼容的测试工具后，优先覆盖 session 恢复、表单 pending/重试、筛选过期响应、邀请接受/拒绝、发送失败保留正文。
5. 三平台手工冒烟脚本写明环境、设备、API URL、测试账户/seed、步骤和结果证据。

### 6.3 发布门槛建议

- **数据不变量：** 50 次相同幂等键并发请求仅 1 次扣币、1 个邀请；并发争抢最后名额不超卖；接受重放仅 1 个会话。
- **授权：** 三用户负向矩阵全部通过；未授权响应不泄露正文或资源元数据。
- **可靠发送：** client message id 重试不重复；block 后双向新消息均失败，失败消息在本地保留。
- **迁移：** 空库、已有基线数据、迁移重复执行三种路径有记录。
- **客户端：** 每个核心 screen 的 loading/empty/error/success/pending/401 至少有行为测试或明确手工证据。
- **跨平台：** iOS/Android 完成 UJ-1 至 UJ-4；Web 若保留 MVP 承诺，同样完成并验证刷新/返回/linking。

## 7. PRD 验收条款建议（不修改原文）

在 PRD 进入 `final` 或 implementation-readiness 通过前，建议由产品/架构产物承接以下明确化：

1. 将 FR-8/12 的金币与状态机决策写成规则表，消除退款、名额、接受并发的歧义。
2. 把 FR-16 的 block 语义从开放问题提升为 MVP 决策；定义历史可见、发现过滤、邀请和消息行为。
3. 固定主题、回应偏好、非精确属性的枚举与未知值策略。
4. 把“高风险内容治理”拆成可实现 MVP：客户端/服务端规则提示 + 举报入口 + 静态地区资源；不要暗示未接入的智能识别能力。
5. 为限流、触控尺寸、输入长度、请求超时/重试、分页大小、性能与用户测试协议提供数值阈值。
6. 把 Phase 0 工程基线列为第一个 epic，不允许 UI 开发绕过 schema、授权和会话恢复基础。

## 8. Gate 判定

### 可继续进入 UX 的部分

- 产品愿景、信息架构、三个主标签和 UJ-1 至 UJ-5 足以开始低/中保真 UX。
- UX 可以基于“邀请需接受后聊天”设计页面和状态，但必须把拒绝/过期/退款作为待架构决策标记，不能自行定业务规则。

### 可继续进入架构但必须先决策的部分

- 必须优先闭合 F1、F2、F4；架构文档需包含状态机、事务、授权矩阵、API 契约和迁移策略。

### 不应直接进入完整开发的原因

- 数据库基线不可复现。
- 核心金币/邀请规则未决。
- 安全授权与 block 语义未闭合。
- MVP 横跨全产品与三平台，首个可运行里程碑不清晰。
- 多项成功/验收条件没有可执行阈值。

**最终建议：** `HOLD full implementation / PROCEED with UX + architecture under explicit gates`。完成 Phase 0 与核心状态机契约后，再执行 implementation-readiness；通过后按纵向切片开发。

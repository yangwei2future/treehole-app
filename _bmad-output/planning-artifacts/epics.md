---
stepsCompleted: [1, 2, 3, 4]
status: final
inputDocuments:
  - prds/prd-treehole-app-2026-08-04/prd.md
  - architecture/architecture-treehole-app-2026-08-04/ARCHITECTURE-SPINE.md
  - ux-designs/ux-treehole-app-2026-08-04/DESIGN.md
  - ux-designs/ux-treehole-app-2026-08-04/EXPERIENCE.md
---

# treehole-app - Epic Breakdown

## Overview

本文把 PRD、Quiet Hollow UX 契约与最终架构脊柱拆解为可实现、可追踪的需求库存。目标是交付受控、可运行、可验证的移动优先原型，不代表公开商店发布就绪。

## Requirements Inventory

### Functional Requirements

FR1: 启动时恢复有效会话和协议状态；恢复中不闪屏，401 清理会话并回到登录。

FR2: 提供明确标记为演示模式的手机号/验证码登录，前后端校验、pending 防重并保留失败输入。

FR3: 首次或协议版本变化时要求确认 18+、社区约定、匿名范围和危机边界，且服务端记录版本与时间。

FR4: 发现页覆盖首次加载、内容、空态、错误、刷新和陈旧响应状态。

FR5: 支持主题、同城和相同性别筛选，切换仅产生有效请求且不可用条件有解释。

FR6: 树洞卡片展示正文摘要、相对时间、回应进度和可操作状态，并满足无障碍触控与标签要求。

FR7: 投递者选择主题、回应偏好并输入归一化后的 1–200 字内容，看到字数、匿名范围、社区与高风险提示，键盘不遮挡且离开保护草稿。

FR8: 投递允许 1–3 个回应名额；首个免费，额外每个 5 金币，服务端原子校验余额与真实成本。

FR9: 投递 pending 防重且服务端幂等；成功刷新发现页，失败原地保留草稿。

FR10: 树洞详情展示完整内容、回应偏好、剩余名额和成本；缺失/越权一致不可用，作者不能捞取自己的内容。

FR11: 捞取者写首条支持性回应并显式确认 1 金币成本；金币不足、已满、重复邀请为稳定错误，失败保留草稿。

FR12: 邀请、扣币、占位、退款和会话按 `pending|accepted|rejected|expired|cancelled|blocked` 状态机原子且幂等；只有接受创建唯一会话，屏蔽后旧会话永久只读且解除不恢复同意。

FR13: 消息页分别展示待处理邀请和会话，覆盖独立 loading/empty/error/refresh 状态，并允许有权用户接受、拒绝或撤回。

FR14: 会话成员按游标分页读取消息，以认证用户判断归属，初次定位最新且加载更早内容不跳动。

FR15: 发送消息展示 pending/sent/failed，失败正文可重试，快速操作不重复，失焦停止轮询并忽略旧响应。

FR16: 在详情、邀请和聊天提供举报、屏蔽及离开入口；明确危险操作后果，屏蔽立即生效，举报保存受限证据并返回受理编号。

FR17: 用户查看和版本化编辑匿名昵称、简介及非精确属性，前后端校验一致，失败保留输入且不暴露手机号/精确位置。

FR18: 用户查看账本派生余额、每日补足规则和最近明细；Asia/Shanghai 同一业务日并发只产生一条补足事件。

FR19: 用户可退出并重新查看安全、隐私、社区和危机帮助；退出清理 token、草稿和会话态并 reset 到登录。

FR20: 所有资源同时执行认证和对象级授权；401/404/409/422 语义稳定且不泄露资源存在性。

FR21: 全产品统一 pending、成功、错误、空态和重试语言；颜色不是唯一信号，关键控件具备可访问标签。

FR22: 登录、发帖、邀请、消息和举报实施输入/长度校验与限流；治理状态过滤一致，不泄露内部错误；危机提示保留草稿且不承诺实时救援。

### NonFunctional Requirements

NFR1: 常用页面在正常网络下 2 秒内显示骨架或有效状态；列表与聊天不因并发请求明显卡顿。

NFR2: 金币、名额、邀请和会话写入具备事务原子性、数据库唯一性与重放幂等，失败不丢草稿、不重复扣币。

NFR3: JWT 有过期时间且无生产默认密钥；CORS 使用允许列表，全部资源执行对象级授权，日志不含密钥与敏感正文。

NFR4: 不记录或分析手机号、JWT、私聊正文和精确位置；举报证据服务端抓取、脱敏、限长并与普通用户 DTO 隔离。

NFR5: 关键操作满足可读标签、iOS 44pt/Android 48dp 触控下限、非纯颜色状态、键盘与动态文字适配及 Web 焦点可见性。

NFR6: iOS、Android、Web 均可完成核心旅程，API 基址环境化；Web 直接 URL、刷新和浏览器返回符合路由契约。

NFR7: 可从干净环境通过根锁文件、PostgreSQL 16、迁移、种子和测试重复建立受控原型；启动不隐式修改 schema。

NFR8: `/health` 与 `/ready` 区分进程和 schema 就绪；信号关闭停止接收请求并释放数据库池。

### Additional Requirements

- 保持 Expo 57 / React 19 / React Native 0.86 / React Navigation 7，采用分层模块化单体和纵向 feature slices。
- 工程基线首先建立 `createApp(deps)`、独立 `server.js`、环境验证、统一 transport/ApiError、请求 ID 与隐私安全日志。
- 根 `package-lock.json` 是唯一依赖安装权威；Node 最低 22.13，`.nvmrc`/CI 使用 22.13.1；禁止 nested server lock。
- `compose.yaml` 固定 PostgreSQL 16.14 并提供健康检查；所有数据库命令仅从 `DATABASE_URL` 取连接。
- ordered SQL migration 是 schema 唯一真相；Brownfield 只做 additive v2 建表/回填/校验/切换，旧结构暂留，清理另开迁移。
- 建立 migration advisory lock、checksum/version 表、`migrate`、demo-only `seed/reset` 和 schema readiness 检查。
- reset/seed 只允许 `DEMO_MODE=true` 且数据库名明确为 demo/test，并旋转 session epoch 使旧 JWT 失效。
- SessionProvider 是客户端会话唯一权威；native token 用 SecureStore，Web token 用 session storage adapter，AsyncStorage 只保存非权威协议缓存与按用户隔离草稿。
- 协议服务端 `(user_id, agreement_version, accepted_at)` 权威；bootstrap 返回 required/accepted version，本地缓存不得绕过 SafetyGate。
- 导航只传字符串 ID，根 guard 执行 auth/SafetyGate reset；Web linking 遵循 UX Route Contract 与 redirect-back。
- API 统一 `{code,data}` / `{code,message,field_errors}`；401/404/409/422/429/503 映射稳定 `ApiError`，未知错误不暴露数据库文本。
- `server/src/contracts` 的版本化 schema 与 JSON fixtures 是客户端/服务端 DTO 权威；ID 为字符串、时间 ISO 8601，repository row 不直接越界。
- 普通列表使用 exclusive `(timestamp,id)` opaque cursor；random discover 使用带 seed 的 `(rank,id)` cursor，终点 `next_cursor:null` 且无重复/缺口。
- 每个 top-level command 拥有一个 UnitOfWork，command 不调用 command；repositories 只接受 transaction client 且不自行开事务。
- 锁顺序为 user → post → invitation → conversation，同类按 ID 升序；deadlock/serialization 重试两次后返回可重试 503。
- ledger sum 是金币余额；邀请 `pending|accepted` 数量是占用名额；禁止 `users.coins` 与 `fished_count` 可变重复计数。
- 发布额外名额、邀请扣币/退款、每日补足必须先锁 user anchor、在同一事务内计算余额并追加唯一业务事件。
- 外部 commands 使用 `Idempotency-Key` + stable operation + canonical request hash + stored response replay；profile 例外使用 `If-Match` 版本冲突恢复。
- 邀请过期由注入 clock 的单一服务处理；容量敏感路径先按目标过期，批任务使用 bounded `SKIP LOCKED` 和唯一退款事件。
- ContentGuard 统一输入治理；内容状态仅 `active|hidden|removed`，普通 repository 只返回 active。
- 原型限流为共享 fixed-window buckets：认证操作按 actor，登录按 IP，`trust proxy=false`，稳定返回 `429 RATE_LIMITED`。
- 举报快照只从服务端 allowlist 字段生成，经统一 redactor 归一化、移除联系方式/链接样式标识并限 500 字；无普通用户读取路由。
- server integration tests 串行，fixture 的单一 client 拥有外层 begin/rollback，注入的 test UnitOfWork 加入该事务而不另开/提交连接。
- 每个纵向切片至少覆盖失败与重复操作；客户端使用 jest-expo + RNTL，服务/仓储使用 `node:test` 与可注入 transport/storage/timer/clock。
- 受控原型只使用演示账号与合成数据，不接真实短信、支付、推送、AI 诊断或公开注册；公开发布前另过治理、隐私、删除、保留和地区化资源门禁。

### UX Design Requirements

UX-DR1: 建立 Quiet Hollow theme adapter，落地 canvas/surface/ink/primary/support/success/warning/danger/border/focus 语义色，屏幕不得自定义品牌色。

UX-DR2: 落地 4px 基础间距、8–40 常用节奏、20px 移动 gutter、680px Web content max、8/12/16/24/full 圆角和系统字体层级。

UX-DR3: numeric React Native 字体与 lineHeight 支持 200% 动态文字；Web 保留 CSS 单位，正文和安全信息不截断。

UX-DR4: 实现 canonical `app-header`，最小 56px，标题左对齐且右侧最多一个动作/金币摘要。

UX-DR5: 实现 primary/secondary/danger 按钮语义；单屏一个视觉主操作，pending 尺寸稳定、防重并支持文本换行增高。

UX-DR6: 实现 `hollow-card`，固定展示主题、摘要、偏好、时间与名额；整卡点击且内部不嵌套第二主操作。

UX-DR7: 实现单选 `filter-chips`，暴露已选 accessibility state，切换时保留旧列表并取消/忽略陈旧请求。

UX-DR8: 实现带标签、字数、字段错误、焦点边界和草稿恢复的 `composer`，联系方式采用“提示→可编辑→明确违规才阻断”。

UX-DR9: 实现 `cost-summary`，提交前逐行展示当前余额、成本、结果余额及邀请退款规则，不采用营销样式。

UX-DR10: 实现 `invitation-card`，展示关联树洞、首条回应、成本和终态，并依据用户角色提供接受/拒绝/撤回。

UX-DR11: 实现三行层级的 `conversation-row`，展示匿名头像、关联摘要、最近消息、时间和状态，不渲染无权数据。

UX-DR12: 实现 `message-bubble` 和 `message-composer`，以对齐+颜色+标签区分归属，失败消息原位保留重试，blocked 时替换只读说明。

UX-DR13: 实现单层 `safety-menu` 与 Report modal route；举报和屏蔽分离，打开聚焦标题、关闭回触发点，Web focus trap/Escape 可用。

UX-DR14: 实现共享 `state-panel` 覆盖 skeleton/loading/empty/error/unavailable 与恢复入口；refreshing 保留已有内容。

UX-DR15: 实现最多两行、仅承载非阻断结果的 `toast`；扣币、退款、邀请、屏蔽和举报结果必须留在页面内可再次读取。

UX-DR16: 建立 Launch、Login、SafetyGate、Discover、Compose、PostDetail、Messages、Chat、Profile、EditProfile、SafetyCenter、Report 的完整路由和 Web paths。

UX-DR17: 为每个 surface 实现 EXPERIENCE.md Surface State Matrix；Messages 与 Profile 的区块错误相互隔离，不因局部失败遮盖成功内容。

UX-DR18: Compose 草稿按 userId，邀请回复按 userId+postId 隔离；普通导航/崩溃/离线保留，成功/放弃/退出/reset 清除。

UX-DR19: Discover 使用有限批次和明确刷新，禁止无限滚动、热榜、摇一摇随机匹配、隐藏扣币和自动私聊。

UX-DR20: Compose/Chat 使用 SafeAreaProvider、insets 与 KeyboardAvoidingView，输入和主操作在 iOS/Android 键盘下均可达。

UX-DR21: 所有关键状态同时用文案/图标表达；普通文本对比 ≥4.5:1，控件边界/焦点 ≥3:1，Web 有可见 focus ring。

UX-DR22: 关键触控目标 iOS ≥44pt、Android ≥48dp；VoiceOver/TalkBack 标签包含角色和状态，焦点顺序符合视觉阅读顺序。

UX-DR23: 异步更新使用 live announcement；错误后焦点到摘要或首个字段；Reduce Motion 下移除位移与缩放动画。

UX-DR24: Android 不假设固定状态栏高度；Web 支持直接 URL、新标签、刷新和浏览器返回，不依赖 hover/滑动手势。

UX-DR25: 使用短、完整、无评判的中文；不声称绝对匿名、医疗效果或实时危机响应，不为脆弱内容做夸张庆祝。

### FR Coverage Map

FR1: Epic 1 / Story 1.6 - 恢复会话并稳定路由到正确入口。

FR2: Epic 1 / Story 1.6 - 通过受控演示登录建立可信会话。

FR3: Epic 1 / Story 1.7 - 完成服务端权威的年龄与社区约定确认。

FR4: Epic 2 - 在发现页获得完整异步状态与恢复路径。

FR5: Epic 2 - 使用主题、同城和相同性别筛选有限批次内容。

FR6: Epic 2 - 从可访问的树洞卡片理解内容与可操作状态。

FR7: Epic 2 - 在保护草稿与柔性护栏下写一条树洞。

FR8: Epic 2 - 在发布前理解回应名额、成本与余额影响。

FR9: Epic 2 - 可靠、幂等地投递并回到刷新后的发现页。

FR10: Epic 3 / Story 3.2 - 查看可回应树洞的完整上下文与容量。

FR11: Epic 3 / Story 3.3 - 明确成本后提交一条支持性首回应。

FR12: Epic 3 / Stories 3.1, 3.3–3.4 - 通过过期协调、原子邀请状态机与双向同意建立会话。

FR13: Epic 4 - 分区处理邀请并浏览有权访问的会话。

FR14: Epic 4 - 稳定分页阅读一对一消息。

FR15: Epic 4 - 发送、观察结果并原位重试消息。

FR16: Epic 4 - 从相关 surface 举报、屏蔽或离开互动。

FR17: Epic 5 - 查看并安全编辑匿名资料。

FR18: Epic 5 - 理解账本余额、每日补足和最近明细。

FR19: Epic 5 - 重新查看帮助与边界并彻底退出会话。

FR20: Epic 1 / Story 1.5 - 建立所有后续资源继承的认证与对象授权边界。

FR21: Epic 1 / Stories 1.4–1.5 - 建立后续 surface 复用的一致异步反馈与可访问基础。

FR22: Epic 1 / Story 1.5 - 建立后续写入继承的校验、限流、治理与安全错误边界。

## Epic List

### Epic 1: 安全、可预测地进入 Quiet Hollow

用户能从启动恢复、演示登录和安全确认稳定进入应用，并获得一致、可访问、不会泄露内部信息的交互基础；后续 epics 直接复用会话、授权、错误、限流、治理和共享 UI 边界。

**FRs covered:** FR1, FR2, FR3, FR20, FR21, FR22

### Epic 2: 安静地发现并投递一条心事

已进入的用户能浏览有限批次树洞、切换有解释的筛选条件，并在明确匿名范围、回应偏好、金币成本和草稿保护后可靠投递内容。

**FRs covered:** FR4, FR5, FR6, FR7, FR8, FR9

### Epic 3: 通过双向同意发出倾听邀请

倾听者能理解一条树洞的边界、容量与成本，提交首条支持性回应；投递者接受前不会开启私聊，所有扣币、退款、过期、占位与会话结果保持原子一致。

**FRs covered:** FR10, FR11, FR12

### Epic 4: 继续或安全结束一段一对一互动

双方能处理邀请、阅读和发送消息，并在不舒服时立即举报、屏蔽或离开；失败可恢复，屏蔽后的历史会话按契约永久只读。

**FRs covered:** FR13, FR14, FR15, FR16

### Epic 5: 理解并掌控匿名账户

用户能查看和编辑匿名资料，理解金币来源与最近明细，重新访问帮助和安全边界，并彻底退出当前设备会话。

**FRs covered:** FR17, FR18, FR19

## Epic 1: 安全、可预测地进入 Quiet Hollow

用户能从启动恢复、演示登录和安全确认稳定进入应用，并获得一致、可访问、不会泄露内部信息的交互基础；后续 epics 直接复用会话、授权、错误、限流、治理和共享 UI 边界。

### Story 1.1: 从干净环境启动受控原型

As a 演示参与者,
I want 在任意受支持环境中稳定启动同一套客户端、API 和演示数据库,
So that 我进入产品前不会遇到依赖、schema 或旧会话造成的不确定状态。

**Requirements:** NFR6, NFR7, NFR8；AD-6, AD-13, AD-22

**Acceptance Criteria:**

**Given** 一个只安装 Node 22.13.1、npm 和 Docker 的干净 checkout
**When** 操作者在仓库根执行 `npm ci`、启动 PostgreSQL 16.14 并启动 API
**Then** 根 lock 是唯一安装源，`createApp(deps)` 可在不监听端口时测试，`server.js` 单独拥有配置、pool 和 listen
**And** 缺少必需环境变量时服务不会用静默默认密钥启动。

**Given** API 正在启动或收到 SIGTERM/SIGINT
**When** 操作者查询 `/health` 或终止服务
**Then** health 只反映进程状态，服务停止接收新请求并关闭 pool
**And** Expo client 仅从静态 `EXPO_PUBLIC_API_URL` 获取公开 API 基址。

### Story 1.2: 可重复迁移并安全重置演示数据

As a 演示参与者,
I want 每次启动都使用可验证的 schema 和可清除的合成数据,
So that 我不会受到另一轮测试数据或手工数据库状态影响。

**Requirements:** NFR7, NFR8；AD-10, AD-13, AD-22

**Acceptance Criteria:**

**Given** 空 PostgreSQL 16 数据库
**When** 操作者运行 migrate
**Then** ordered migrations 在 advisory lock 下写入 checksum/version 记录并建立当前故事所需的 runtime/session schema
**And** 重复或并发运行不重复应用，`/ready` 只在 required schema version 满足时成功。

**Given** `DEMO_MODE` 未开启或数据库名不含 demo/test
**When** 操作者尝试 seed 或 reset
**Then** 命令拒绝并解释安全条件
**And** 合法 seed 使用确定性合成数据，合法 reset 清除受控数据并原子旋转持久 session epoch。

### Story 1.3: 共享事务隔离的数据库测试

As a 开发者代表的演示用户,
I want 关键写入在隔离测试中得到与生产相同的事务结果,
So that 我不会在演示时遭遇测试未发现的部分提交或跨用例污染。

**Requirements:** NFR2, NFR7；AD-12, AD-15, AD-22

**Acceptance Criteria:**

**Given** server integration fixture 已 checkout 单一数据库 client 并开启外层事务
**When** command 通过注入的 test UnitOfWork 写入
**Then** `withTransaction` 加入该 client 而不另开、commit 或释放连接
**And** fixture 最终 rollback 后无数据泄漏。

**Given** 同一测试故意抛出 domain 或数据库错误
**When** UnitOfWork 退出
**Then** 该 command 的全部写入均不可见
**And** harness contract test 在串行 `node:test` 中稳定通过。

### Story 1.4: 使用 Quiet Hollow 共享界面基础

As a 用户,
I want 所有页面使用安静、一致且可访问的视觉与反馈组件,
So that 我无需猜测每个按钮、状态或错误的含义。

**Requirements:** FR21；UX-DR1, UX-DR2, UX-DR3, UX-DR4, UX-DR5, UX-DR14, UX-DR15, UX-DR21, UX-DR22, UX-DR23

**Acceptance Criteria:**

**Given** 任意客户端 surface
**When** 页面渲染 app-header、基础按钮、state-panel 或 toast
**Then** 它只使用 `src/theme` 的 Quiet Hollow 语义 token 与这些 canonical primitives
**And** 不出现 screen-local 品牌色、emoji-only 功能图标或并列多个视觉主操作。

**Given** 字体缩放到 200% 或运行在 Web 键盘导航
**When** 用户浏览关键操作、安全文案和错误
**Then** 文本不截断、控件可增高、焦点环可见且阅读顺序正确
**And** 触控目标满足 iOS 44pt / Android 48dp，颜色不是唯一状态信号。

**Given** 页面发生 loading、refreshing、empty、recoverable error、pending 或 success
**When** shared state primitives 呈现状态
**Then** skeleton 不闪空态、refresh 保留内容、错误提供恢复入口、pending 防重且尺寸稳定
**And** 非阻断 toast 最多两行，关键财务/安全结果保留在页面内。

**Given** 后续 feature 首次需要 hollow-card、filter-chips、composer、invitation-card 或 message compounds
**When** owning story 实现该组件
**Then** 复用本故事的 theme、typography、focus、touch 和 async-state primitives
**And** 本故事不提前创建没有消费者的 feature compounds。

### Story 1.5: 建立可继承的安全 API 边界

As a 用户,
I want 后续每个资源都能复用同一套授权、限流与安全错误契约,
So that 新功能不会因各自实现方式而泄露数据或暴露内部细节。

**Requirements:** FR20, FR21, FR22；UX-DR17, UX-DR21, UX-DR22, UX-DR25

**Acceptance Criteria:**

**Given** shared request-id、auth、rateLimit、ContentGuard、error middleware 和 contract-test helper
**When** 代表性 probe routes 分别触发未认证、对象越权、状态冲突、字段错误、限流和意外错误
**Then** 返回稳定 401/404/409/422/429/500 envelope，越权/缺失不区分，未知错误不含 SQL/stack
**And** contract helper 可由后续每个 resource story 注入其 route 并重复运行，不声称验证尚不存在的 routes。

**Given** login-style IP bucket 或 authenticated actor bucket 超限
**When** shared rateLimit 计算 key
**Then** 返回 `429 RATE_LIMITED`，`trust proxy=false`
**And** 日志只包含 request ID、route、code、timing，不记录手机号、JWT 或正文。

**Given** probe content 通过或拒绝 ContentGuard
**When** 输入满足/违反类型、长度与明确阻断规则
**Then** 通过内容映射为 active，拒绝返回 typed 422，普通 repository probe 只读取 active
**And** `hidden|removed` 仅由 safety-admin repository seam 可读。

### Story 1.6: 恢复会话并完成演示登录

As a 成年演示用户,
I want 启动时恢复会话或通过明确的演示入口登录,
So that 我能稳定进入正确页面且理解这不是真实短信认证。

**Requirements:** FR1, FR2；UX-DR16, UX-DR17, UX-DR24, UX-DR25

**Acceptance Criteria:**

**Given** App 冷启动
**When** SessionProvider 从 native SecureStore 或 Web session adapter 恢复 token 并请求 bootstrap
**Then** Launch 只显示稳定 restoring 状态，有效会话按协议状态进入 SafetyGate/Main，无会话 reset 到 Login
**And** 401 清理 token 且不能通过返回键回到受保护页面。

**Given** demo reset 已旋转持久化 session epoch
**When** 客户端使用 reset 前签发的 JWT 请求 bootstrap
**Then** authenticate middleware 比较 token epoch 后返回 401
**And** SessionProvider 清理旧 token 并 reset 到 Login。

**Given** 用户在 Login 输入演示手机号和验证码
**When** 输入合法并提交
**Then** 客户端和服务端均校验格式，按钮 pending 防重，API 使用 `Idempotency-Key`
**And** 成功 token 有过期时间并只由 SessionProvider 持久化。

**Given** 登录输入无效、限流或服务不可用
**When** 服务返回 422、429 或可恢复错误
**Then** 页面显示稳定中文错误、保留手机号并把焦点移到错误摘要或字段
**And** 不展示 SQL、stack、token 或内部配置。

### Story 1.7: 确认年龄与社区约定

As a 首次进入或条款已更新的用户,
I want 在进入社区前理解年龄、匿名范围和危机边界,
So that 我能在知情情况下决定是否继续。

**Requirements:** FR3；UX-DR16, UX-DR17, UX-DR25

**Acceptance Criteria:**

**Given** bootstrap 返回 accepted agreement version 低于 required version
**When** 用户尝试进入受保护的 Main 或深链
**Then** root guard 导向 SafetyGate 并保留合法 redirectPath
**And** AsyncStorage 的旧缓存不能绕过服务端权威版本。

**Given** 用户尚未确认 18+ 与社区约定
**When** SafetyGate 渲染
**Then** 主操作不可用并用文字与可访问状态说明原因
**And** 页面明确产品不是治疗、实时监控或危机救援服务。

**Given** 用户确认并提交
**When** AgreementCommandService 以 `agreement.accept.v1` 处理请求
**Then** 服务端保存 `(user_id, version, accepted_at)` 并可重放结果，随后 reset 到 Main/redirectPath
**And** 保存失败留在当前页，拒绝继续可安全退出登录。

## Epic 2: 安静地发现并投递一条心事

已进入的用户能浏览有限批次树洞、切换有解释的筛选条件，并在明确匿名范围、回应偏好、金币成本和草稿保护后可靠投递内容。

### Story 2.1: 浏览有限批次的树洞

As a 愿意倾听的用户,
I want 在发现页浏览清晰、有限且不会制造焦虑的内容批次,
So that 我能从容选择是否打开一条心事。

**Requirements:** FR4, FR6；UX-DR4, UX-DR6, UX-DR14, UX-DR17, UX-DR19, UX-DR21, UX-DR22

**Acceptance Criteria:**

**Given** 用户进入 Discover
**When** posts query 完成
**Then** 页面展示倾诉/倾听入口和使用 `hollow-card` 的有限批次
**And** 卡片包含主题、摘要、相对时间、回应偏好、占用进度与文案化可操作状态。

**Given** cold load、refresh、empty 或 API error
**When** 页面状态变化
**Then** 使用共享 state-panel；refresh 保留已有卡片，错误可重试，空态提供 Compose 入口
**And** 不实现无限滚动、热榜或刺激性红点。

**Given** 用户打开卡片
**When** 卡片可操作
**Then** 仅导航到 `/posts/:postId` 并传字符串 ID
**And** 自己的、已满或已邀请卡片同时用文案、状态和 accessibility label 说明不可邀请原因。

### Story 2.2: 切换可解释的发现筛选

As a 倾听者,
I want 按主题、同城或相同性别切换发现内容,
So that 我能在不暴露精确位置的前提下找到更愿意回应的内容。

**Requirements:** FR5；UX-DR7, UX-DR17, UX-DR19

**Acceptance Criteria:**

**Given** Discover 已有一批内容
**When** 用户选择一个 filter-chip
**Then** chip 以 selected accessibility state 呈现，只发出一个新 query 并保留旧内容到新结果返回
**And** 上一请求被取消或其 generation 失效，旧响应不能覆盖新条件。

**Given** 用户资料缺少同城或性别信息
**When** 选择相应筛选
**Then** 页面在当前位置解释条件不可用，并提示可稍后在个人资料中补充
**And** 不把条件缺失伪装为无内容。

**Given** random discover 分页
**When** 使用同一 opaque seed cursor 获取后续批次
**Then** `(rank,id)` exclusive contract 不重复、不遗漏
**And** `next_cursor:null` 明确表示本批探索结束。

### Story 2.3: 编写并恢复投递草稿

As a 想倾诉的用户,
I want 在明确边界与柔性提示下写一条树洞并自动保留草稿,
So that 网络、导航或误操作不会抹掉我的表达。

**Requirements:** FR7；UX-DR8, UX-DR16, UX-DR18, UX-DR20, UX-DR25

**Acceptance Criteria:**

**Given** 用户进入 Compose
**When** 选择主题、回应偏好并输入正文
**Then** composer 显示 1–200 字实时计数、匿名范围和社区提示，前后空白归一化
**And** 草稿按 userId 保存，崩溃、离线和普通导航后可恢复。

**Given** 内容包含联系方式样式或高风险表达
**When** ContentGuard 评估输入
**Then** 联系方式先给出可编辑提示，明确违规才阻断；高风险提示提供通用紧急服务与帮助入口
**And** 两种提示都不删除草稿，也不承诺实时响应。

**Given** 键盘打开、动态字体放大或用户带草稿返回
**When** 页面布局和返回动作执行
**Then** 正文与主操作始终可达，返回前给出保存/放弃确认
**And** 显式放弃才清除该用户草稿。

### Story 2.4: 看清成本后可靠投递

As a 投递者,
I want 在发布前看到回应名额和真实金币影响并只产生一次结果,
So that 我不会因重复点击或并发余额变化被多扣币。

**Requirements:** FR8, FR9；UX-DR5, UX-DR9, UX-DR14, UX-DR15, UX-DR17, UX-DR18

**Acceptance Criteria:**

**Given** 用户选择 1–3 个回应名额
**When** cost-summary 计算预览
**Then** 首个名额免费、额外每个 5 金币，并展示当前余额、成本和提交后余额
**And** preview 标明服务端规则是最终权威。

**Given** 用户提交合法草稿
**When** PostCommandService 处理 `post.publish.v1`
**Then** 先锁 user anchor、在同一 UnitOfWork 内验证 ledger sum、追加唯一成本事件并创建 post
**And** 同 key 同 payload 重放相同 post DTO，不同 payload 返回 409。

**Given** 余额不足、422、网络错误或并发冲突
**When** 发布失败
**Then** 不创建 post、不产生部分账本记录，页面保留全部草稿和费用摘要
**And** 成功才清草稿、显示页面内确认并返回刷新后的 Discover。

## Epic 3: 通过双向同意发出倾听邀请

倾听者能理解一条树洞的边界、容量与成本，提交首条支持性回应；投递者接受前不会开启私聊，所有扣币、退款、过期、占位与会话结果保持原子一致。

### Story 3.1: 可靠过期待处理邀请

As a 倾听者和投递者,
I want 24 小时未处理的邀请自动结束并退款释放名额,
So that 陈旧等待不会永久占用我的金币或树洞容量。

**Requirements:** FR12；UX-DR10, UX-DR15, UX-DR17

**Acceptance Criteria:**

**Given** migration 建立 invitation lifecycle、expires_at 与唯一退款 ledger event 所需的最小 schema，并有一条 seeded due pending invitation
**When** injected clock 触发 target/user-scoped reconciliation
**Then** 状态成为 expired，唯一 `invitation_refund:<id>` 事件退还 1 金币并释放容量
**And** 每条在自己的 UnitOfWork 内完成，重复执行不重复退款。

**Given** 维护任务并发运行或中途失败
**When** bounded `FOR UPDATE SKIP LOCKED` batches 执行
**Then** 同一 invitation 最多处理一次，可重复运行直到没有相关 due row
**And** 一个失败 item 不会提交半个状态转换。

**Given** 后续 capacity-sensitive service 需要排除到期邀请
**When** 调用 shared target-post reconciliation primitive
**Then** primitive 加入调用者已有 UnitOfWork 而不嵌套 command
**And** 当前故事以 seeded post/invitation contract test 证明该 seam 可复用。

### Story 3.2: 理解树洞详情与邀请资格

As a 倾听者,
I want 在回应前看到完整内容、偏好、容量与成本,
So that 我知道自己的回应是否合适以及提交后会发生什么。

**Requirements:** FR10；UX-DR9, UX-DR16, UX-DR17, UX-DR21, UX-DR22

**Acceptance Criteria:**

**Given** 有效且有权访问的 postId
**When** PostDetail 加载
**Then** 展示完整正文、主题、回应偏好、剩余名额、1 金币成本和“接受后才能聊天”说明
**And** 普通文本、费用和退款说明在 200% 字体下完整可达。

**Given** post 缺失、越权、属于当前用户、已满、已邀请或金币不足
**When** eligibility query 返回状态
**Then** 缺失/越权使用同一不可用 surface，其他状态显示具体不可操作原因
**And** 不展示邀请 composer 或可重复提交的主操作。

**Given** eligibility query 执行
**When** 计算剩余容量
**Then** 使用 Story 3.1 target-post reconciliation 后以 pending|accepted invitations 计数
**And** 不读取或维护 `fished_count`。

### Story 3.3: 原子创建倾听邀请

As a 倾听者,
I want 写一条首回应并明确确认 1 金币成本,
So that 我能表达支持而不会在对方同意前误入私聊。

**Requirements:** FR11, FR12；UX-DR5, UX-DR8, UX-DR9, UX-DR17, UX-DR18

**Acceptance Criteria:**

**Given** 用户输入合法首回应并确认成本
**When** InvitationCommandService 处理 `invitation.create.v1`
**Then** 按锁顺序取得 user/post anchor，在一个 UnitOfWork 内过期目标旧邀请、验证余额/容量/屏蔽关系、扣 1 金币并创建 pending invitation
**And** 同一邀请者对同一 post 最多一个有效邀请，不创建 conversation。

**Given** 同一请求重试或两个请求竞争最后名额
**When** idempotency/unique/lock 规则生效
**Then** 同 key 重放同一 invitation DTO，只有一个请求占位扣币，另一个得到稳定 409
**And** 任一步失败都回滚，回复草稿保留。

**Given** 创建成功
**When** PostDetail 更新
**Then** 页面内显示 pending、24 小时过期、对方接受后才能聊天及退款规则
**And** 成功才清除 userId+postId 草稿。

### Story 3.4: 接受、拒绝或撤回邀请

As a 邀请参与者,
I want 根据自己的角色处理 pending 邀请,
So that 双方都能明确同意或结束，而不会产生孤立会话或丢失金币。

**Requirements:** FR12；UX-DR10, UX-DR14, UX-DR15, UX-DR17

**Acceptance Criteria:**

**Given** 投递者查看一条 pending invitation
**When** 接受操作成功
**Then** 同一 UnitOfWork 将状态改为 accepted 并创建唯一 conversation/members
**And** 后续同 key 重放同一 conversation ID，重复/终态操作不可再写。

**Given** 投递者拒绝或邀请者撤回 pending invitation
**When** transition command 成功
**Then** 状态成为 rejected/cancelled，追加唯一退款 ledger event 并立即释放容量
**And** 终态卡片只读并解释结果。

**Given** 操作时状态已由另一个设备改变
**When** service 返回 409
**Then** 客户端刷新该 invitation 并解释状态刚刚变化
**And** 不再次扣币、退款或创建会话。

## Epic 4: 继续或安全结束一段一对一互动

双方能处理邀请、阅读和发送消息，并在不舒服时立即举报、屏蔽或离开；失败可恢复，屏蔽后的历史会话按契约永久只读。

### Story 4.1: 在消息页处理邀请与会话

As a 用户,
I want 在一个清晰页面分别查看待处理邀请和现有会话,
So that 我知道哪些需要决定、哪些可以继续交谈。

**Requirements:** FR13；UX-DR10, UX-DR11, UX-DR14, UX-DR17

**Acceptance Criteria:**

**Given** 用户进入 Messages
**When** invitations 和 conversations queries 独立加载
**Then** 两个分区分别呈现 cold/empty/error/refresh 状态，一个失败不遮盖另一个成功内容
**And** 只返回当前用户有权访问且未因 block 隐藏的 DTO。

**Given** invitation-card 或 conversation-row 渲染
**When** 用户阅读条目
**Then** 展示关联树洞摘要、首回应/最近消息、时间和文字状态，角色匹配相应动作
**And** 接受成功进入字符串 conversationId 的 Chat，拒绝/撤回留在刷新后的 Messages。

### Story 4.2: 分页阅读一对一消息

As a 会话成员,
I want 稳定阅读最近消息并加载更早内容,
So that 我能理解对话上下文而不会因分页跳动或越权泄露困扰。

**Requirements:** FR14；UX-DR12, UX-DR16, UX-DR17, UX-DR20, UX-DR24

**Acceptance Criteria:**

**Given** 当前用户是 conversation member
**When** Chat 初次加载
**Then** 定位最新消息，message-bubble 通过 user ID、对齐、颜色和标签区分自己与对方
**And** blocked conversation 显示历史但 composer 被只读说明替换。

**Given** 用户请求更早消息
**When** exclusive `(timestamp,id)` cursor 返回下一页
**Then** 相同时间的消息仍无重复/缺口，prepend 后视觉位置不跳动
**And** 末页返回 `next_cursor:null`。

**Given** 用户不是 member 或 conversation 不存在
**When** 直接访问 URL
**Then** 返回同一不可用 surface 且不泄露 conversation 是否存在
**And** 浏览器返回回到 Messages。

### Story 4.3: 发送并重试消息

As a 会话成员,
I want 发送消息并清楚看到送达或失败,
So that 网络问题不会让我重复发送或丢失原文。

**Requirements:** FR15；UX-DR12, UX-DR14, UX-DR17, UX-DR20, UX-DR23

**Acceptance Criteria:**

**Given** active conversation 和非空合法消息
**When** 用户点击发送
**Then** 原位显示 pending message，控件防重，MessageCommandService 以 `message.send.v1` 在一个 UnitOfWork 写入消息和 conversation 时间
**And** 同 key 重试重放同一 message ID。

**Given** 网络或服务失败
**When** 发送未确认
**Then** bubble 保留正文并显示 failed/重试动作，不把内容放回空输入框或伪装成功
**And** retry 使用原 idempotency key。

**Given** Chat 失焦或 query generation 改变
**When** 轮询或在途响应完成
**Then** cleanup 停止后续轮询，陈旧响应不能覆盖新状态
**And** 返回聚焦后重新加载权威消息。

### Story 4.4: 屏蔽并管理只读边界

As a 感到不适的用户,
I want 立即屏蔽对方并理解是否能解除,
So that 我能停止新触达而不会意外恢复旧同意。

**Requirements:** FR16；UX-DR13, UX-DR15, UX-DR16, UX-DR17, UX-DR25

**Acceptance Criteria:**

**Given** 用户从 PostDetail、Invitation 或 Chat 打开 safety-menu
**When** 选择屏蔽并确认后果
**Then** BlockCommandService 以 `block.set.v1` 原子创建 block，并将双方未来发现/邀请互相隐藏、阻止新消息
**And** accept 前 pending invitations 变 blocked、退款释放；accept 后不退款不释放且旧 conversation 永久只读。

**Given** 用户在 SafetyCenter 解除屏蔽
**When** unblock 成功
**Then** 只恢复未来内容可见性，旧 conversation 仍只读
**And** 重新聊天必须创建新邀请并再次双向同意。

**Given** 屏蔽失败或重复请求
**When** mutation 处理
**Then** safety-menu 保留错误与焦点，同 payload 可安全重放
**And** 页面不在服务端确认前伪装已阻断。

### Story 4.5: 提交受限证据的举报

As a 遇到不安全内容的用户,
I want 选择原因并提交一份保护隐私的举报,
So that 我能留下治理信号而不上传整段私聊或暴露身份。

**Requirements:** FR16, FR22；UX-DR13, UX-DR15, UX-DR16, UX-DR17, UX-DR23, UX-DR25

**Acceptance Criteria:**

**Given** 用户从支持举报的 surface 进入 Report modal route
**When** 完成 reason、optional detail、review 和 submit
**Then** 弹层始终只有一层，原生/网页焦点受控，失败保留全部选择
**And** 原因使用 UX 固定枚举，说明举报与屏蔽相互独立。

**Given** ReportCommandService 收到目标 type/id 和原因
**When** 创建报告
**Then** 服务端自行读取 allowlist 目标字段，经统一 redactor 移除联系方式/链接样式标识并限 500 字
**And** 普通用户 DTO/route 永不返回 snapshot，日志不含正文。

**Given** 同一举报重试或已存在
**When** `report.create.v1` 执行
**Then** 重放或返回已有受理编号，页面只承诺“已收到”
**And** 不承诺实时人工处置，用户可另行选择屏蔽。

## Epic 5: 理解并掌控匿名账户

用户能查看和编辑匿名资料，理解金币来源与最近明细，重新访问帮助和安全边界，并彻底退出当前设备会话。

### Story 5.1: 查看分区化个人页

As a 用户,
I want 在个人页分别查看匿名身份和账户帮助入口,
So that 某一部分失败时我仍能使用其他账户功能。

**Requirements:** FR17, FR19；UX-DR4, UX-DR14, UX-DR17, UX-DR21

**Acceptance Criteria:**

**Given** 用户进入 Profile
**When** profile query 加载并呈现账户帮助入口
**Then** 身份区块独立呈现 loading/error/data，失败不遮盖静态帮助、安全和退出入口
**And** 不显示手机号、精确位置或公开主页入口。

**Given** Web 或移动设备呈现 Profile
**When** 用户浏览匿名身份卡和安全/退出入口
**Then** 内容遵循 680px Web 最大宽度和移动安全区
**And** 动态文字下身份与安全文案不截断。

### Story 5.2: 版本化编辑匿名资料

As a 用户,
I want 修改昵称、简介和非精确属性,
So that 我能表达有限身份而不暴露联系方式或精确位置。

**Requirements:** FR17；UX-DR8, UX-DR16, UX-DR17

**Acceptance Criteria:**

**Given** 用户打开 EditProfile
**When** 编辑允许字段并保存
**Then** 客户端与服务端使用一致长度/枚举校验，ProfileCommandService 要求当前 `If-Match` version
**And** 成功返回新 version、更新 SessionProvider user 并回到 Profile。

**Given** 保存失败或出现 version conflict
**When** 客户端处理错误
**Then** 保留输入；冲突后 refetch，若权威字段等于尝试 payload 则视为成功，否则显示冲突并继续保留草稿
**And** 返回有 dirty fields 时提示保存或放弃。

### Story 5.3: 每日补足并查看金币账本

As a 用户,
I want 看到可解释且并发安全的金币余额与明细,
So that 我知道金币从哪里来、花到哪里并信任扣费结果。

**Requirements:** FR18；UX-DR9, UX-DR15, UX-DR17

**Acceptance Criteria:**

**Given** 用户当日首次打开 Profile coin section
**When** CoinRefreshService 以 Asia/Shanghai business_date 执行
**Then** 先锁 user anchor，在同一 UnitOfWork 按 FREE/L1/L2 的 3/10/25 额度追加 `max(0, allowance-current balance)` 事件
**And** 即使金额为 0 也由唯一 `(user,daily_refresh,business_date)` 保证当日只记一次。

**Given** Profile 已能展示身份与帮助区块
**When** coin summary 和 ledger queries 独立加载
**Then** 新增金币区块独立呈现 loading/error/data，局部失败不遮盖其他区块且不显示陈旧余额
**And** 最近三条明细在动态文字下完整展示来源、增减和时间。

**Given** Discover 已由 Epic 2 提供有限批次内容
**When** coin summary query 成功
**Then** app-header 的单一右侧位置显示同一 ledger-sum balance，失败只隐藏摘要并保留发现功能
**And** 不使用硬编码或另一套余额字段。

**Given** 两个设备不同 idempotency keys 并发刷新
**When** 唯一事件发生竞争
**Then** 两个响应得到同一权威 ledger-sum balance 且只存在一条 business event
**And** 不出现 mutable `users.coins`。

**Given** 用户读取 ledger
**When** cursor 分页返回
**Then** 每条明确展示来源、正负金额和 ISO 时间，余额等于全部 ledger sum
**And** profile 展示与发布/邀请/退款后的账本一致。

### Story 5.4: 重新查看帮助并彻底退出

As a 用户,
I want 随时查看社区与危机边界并安全退出当前设备,
So that 我能掌控账户状态且不会留下其他用户可恢复的私人草稿。

**Requirements:** FR19；UX-DR13, UX-DR16, UX-DR17, UX-DR18, UX-DR25

**Acceptance Criteria:**

**Given** 用户进入 SafetyCenter
**When** 查看社区约定、匿名范围、屏蔽列表或危机帮助
**Then** 显示服务端 required/accepted version、通用紧急服务提示和原型不提供实时救援的边界
**And** 地区资源不可用时回退通用文案，不做虚假承诺。

**Given** 用户确认退出登录
**When** SessionProvider 执行 logout
**Then** 清理 SecureStore/Web session token、非权威协议缓存、当前用户 Compose 与 invitation 草稿并 reset 到 Login
**And** 返回键或受保护深链不能重新进入 Main。

**Given** 退出或 reset 后另一演示用户登录
**When** 访问 Compose/PostDetail
**Then** 不恢复上一用户的任何草稿或会话态
**And** 服务端对象授权仍阻止读取上一用户资源。

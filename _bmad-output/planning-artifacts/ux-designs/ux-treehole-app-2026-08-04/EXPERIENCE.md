---
name: Quiet Hollow
status: final
sources:
  - ../../prds/prd-treehole-app-2026-08-04/prd.md
  - ../../../project-context.md
updated: '2026-08-04'
---

# Quiet Hollow — Experience Spine

## Foundation

Expo 57 / React Native 移动优先，iOS 与 Android 核心体验对等，Web 提供完整功能兼容。保留根 Native Stack + Main Bottom Tabs；`DESIGN.md` 是视觉身份唯一来源，本文件只定义行为、状态和流程。受控原型使用合成数据，不宣称实时危机响应或公开商店发布就绪。

## Information Architecture

| Surface | Reached from | Purpose |
|---|---|---|
| Launch | 冷启动 | 恢复 token、年龄确认与路由；仅展示稳定启动态 |
| Welcome / Login | 无有效会话 | 产品定位、演示登录、隐私入口 |
| Safety Gate | 首次登录或条款版本变化 | 18+、匿名范围、社区约定、危机边界 |
| Discover | Main 默认 Tab | 金币摘要、倾诉/倾听双入口、主题筛选、有限批次树洞 |
| Compose | Discover 投递按钮 | 主题、回应偏好、正文、名额与成本 |
| Post Detail | Discover 卡片 | 完整内容、回应偏好、名额、成本与倾听邀请 |
| Messages | Main Tab | 待处理邀请 + 现有会话，状态分区 |
| Chat | 已接受会话 | 关联树洞、一对一消息、发送状态与安全出口 |
| Profile | Main Tab | 匿名资料、金币、帮助、安全与退出 |
| Edit Profile | Profile | 编辑昵称、简介、性别等非精确信息 |
| Safety Center | Profile | 社区约定、危机帮助、屏蔽名单 |
| Report Sheet | 内容/邀请/聊天更多菜单 | 选择原因、说明后果、提交举报 |

底部 Tab 固定为发现、消息、我的。Compose、Post Detail、Chat 位于 Tab 外根 Stack，避免键盘与底栏冲突。弹层最多一层。

### Route Contract

| Route / Web path | Navigator | Params | Guard / success / back |
|---|---|---|---|
| Launch / none | Session bootstrap state | none | 恢复中不可交互；有会话进 Main，无会话 reset 到 Login |
| Login / `/login` | Auth Stack | `redirectPath?` | 已登录 redirect；成功后按条款状态 reset 到 SafetyGate 或 Main |
| SafetyGate / `/safety` | Auth Stack | none | 必须登录；确认后 reset Main；拒绝可退出登录 |
| Discover / `/` | Main Tab | none | 必须登录；Tab 内无历史返回 |
| Compose / `/compose` | Root Stack | none | 必须登录；成功回 Discover，草稿未保存时确认返回 |
| PostDetail / `/posts/:postId` | Root Stack | `postId` | 必须登录；缺失/越权统一不可用；返回 Discover |
| Messages / `/messages` | Main Tab | none | 必须登录；邀请与会话独立渲染状态 |
| Chat / `/conversations/:conversationId` | Root Stack | `conversationId` | 必须为成员；返回 Messages；屏蔽后历史仍可从 Messages 只读打开 |
| Profile / `/profile` | Main Tab | none | 必须登录 |
| EditProfile / `/profile/edit` | Root Stack | none | 必须登录；成功/返回均回 Profile |
| SafetyCenter / `/safety-center` | Root Stack | none | 必须登录；返回 Profile |
| Report / `/report/:targetType/:targetId` | 单层 Modal Route | `targetType`, `targetId` | 关闭原 SafetyMenu 后替换进入，禁止 modal 叠层；关闭恢复触发点焦点 |

Web linking 使用上述稳定路径。直接访问受保护 URL 时保存 `redirectPath`，登录/条款完成后返回；非法参数、资源不存在和对象级越权使用同一不可用 surface。导航参数只传 ID，不传完整业务对象。

## Voice and Tone

| Do | Don't |
|---|---|
| “你的文字会匿名出现，对方只会看到你选择公开的信息。” | “绝对匿名，没人知道你是谁。” |
| “这会消耗 1 枚金币。对方接受后，你们才能继续聊天。” | “花金币立即解锁 TA。” |
| “没有连上服务。内容还在，稍后再试。” | “请求失败（500）。” |
| “如果你或他人正处于即时危险，请立即联系你所在地的紧急服务。这里不是实时监控或危机救援服务。” | “我们会确保你的安全。” |
| “已屏蔽。你们不能继续发送新消息。” | “拉黑成功！” |

语气短、完整、无评判。成功反馈不庆祝脆弱内容；危机和举报文案不使用戏谑、夸张或承诺实时响应的措辞。

## Component Patterns

| Component | Use | Behavioral rules |
|---|---|---|
| app-header | Discover / Messages / Profile | 标题左对齐；右侧只放金币或单一更多入口 |
| button-primary / button-secondary | 全局 | 单屏一个主操作；pending 防重；次按钮承载恢复或返回，不与主操作争抢 |
| hollow-card | Discover | 整卡进入详情；已满/自己的/已邀请状态不可触发邀请并说明原因 |
| filter-chips | Discover | 单选；切换取消/忽略旧请求，保留旧列表直到新结果到达 |
| composer | Compose / Post Detail | 保留草稿；显示字数；退出有未保存确认；联系方式先提示可编辑 |
| cost-summary | Compose / Post Detail | 在提交前显示余额、此次成本、提交后余额与不可退款规则 |
| invitation-card | Messages | 投递者可接受/拒绝；邀请者只能等待、不可撤回；终态不可重复操作 |
| conversation-row | Messages | 匿名头像、关联树洞、最后消息、时间、状态；无权数据不渲染 |
| message-composer | Chat | pending 防重；失败保留消息并显示重试；屏蔽时替换为只读说明 |
| message-bubble | Chat | 按当前用户 ID 判归属；显示发送状态，失败可重试 |
| safety-menu | Post / Invitation / Chat | 举报和屏蔽并列但语义分开；选择后立即给出后果 |
| state-panel | 全局 | loading/empty/error 使用稳定占位，error 提供重试，refreshing 不清空内容 |
| toast | 全局 | 只提示非阻断结果；关键失败必须保留页面内恢复入口 |

组件 inventory 以以上 kebab-case 名称为 canonical；DESIGN.md frontmatter 与 Components 使用相同名字。`chip-active/chip-idle`、`message-mine/message-other` 仅为 variant token，不是独立组件。

## State Patterns

| State | Treatment |
|---|---|
| Initial loading | 与最终布局同形的轻量骨架；不闪现空态 |
| Refreshing | 保留已有内容；在列表顶部或系统刷新控件显示进度 |
| Empty | 解释为何为空，并提供一个最相关动作；不把“无权限”伪装为空态 |
| Recoverable error | 保留内容/草稿，给出一句原因和“再试一次” |
| 401 | 清理会话，返回 Login；不能返回进入 Main |
| 404 resource/authorization | 使用同一“内容不可用”页面，避免泄露存在性 |
| 409 state conflict | 刷新实体并解释“状态刚刚变化”，不重复写入 |
| 422 validation | 绑定到具体字段或动作，不只弹全局提示 |
| Pending write | 禁用触发控件、保持尺寸、阻止重复请求 |
| Success | 轻量页面内确认或 Toast；随后落在可预测的目标页面 |
| Offline | 明确尚未送达；不伪装成功，不清除输入 |

呈现层级：字段校验在字段下；卡片领域状态留在卡片；页面加载/空态/不可用使用 state-panel；写入 pending 留在触发控件；非阻断成功可用 toast；扣币、退款、邀请终态、屏蔽和举报结果必须留在页面可再次读取。异步状态变化使用 live announcement；弹层打开聚焦标题，关闭回到触发控件。

### Surface State Matrix

| Surface | Required states and recovery |
|---|---|
| Launch | restoring；恢复失败清理本地会话并进 Login，不显示 Main 闪屏 |
| Login | idle、字段 422、pending、401、429、演示服务不可用；错误保留手机号并聚焦摘要 |
| SafetyGate | 未勾选、条款版本变化、保存 pending/failed；失败留在当前页并重试 |
| Discover | cold、refreshing、filter-transition、empty、offline/error、stale response；刷新保留内容，筛选失败标明仍显示旧条件 |
| Compose | pristine/draft-restored、联系方式提示、高风险帮助、422、余额不足、pending、failed、success；失败保留草稿 |
| PostDetail | missing/404、own-post、already-invited、full、coin-low、pending、409-refresh、success-waiting |
| Messages | invitations 与 conversations 各自 cold/empty/error；一个分区失败不遮盖另一个；支持 refreshing |
| Chat | cold、load-older、send-pending/sent/failed、offline、404、blocked-readonly；失败消息原位重试 |
| Profile | profile/coin/ledger 三块独立 loading/error；部分失败保留已成功区块，不显示陈旧余额 |
| EditProfile | dirty、422、pending、failed、success；失败保留输入，返回提示未保存 |
| SafetyCenter | blocked-empty/loading/error、unblock-confirm/pending/failed/success；解除不重开旧会话 |
| Report | reason → optional-detail → review → submitting → received/failed；失败保留全部选择，重复举报显示既有编号 |

Compose 草稿使用 AsyncStorage 按 `userId` 隔离；邀请首条回应按 `userId + postId` 隔离。成功、显式放弃、退出登录或受控原型 reset 时清除；普通导航、崩溃和离线保留。高风险帮助提示不得删除草稿。

举报原因固定为：骚扰/威胁、色情内容、仇恨攻击、泄露身份或联系方式、疑似未成年人风险、自伤或即时危险、垃圾内容、其他。用户可选填说明；提交前明确仅附带目标 ID、目标类型、必要文本快照、原因和时间，不上传整段会话。成功只承诺“已收到”并显示编号，不承诺实时人工处置。举报后可选择同时屏蔽，但默认不替用户决定；屏蔽无需先举报。

危机帮助默认使用“联系你所在地的紧急服务”的通用内容；只有用户明确选择地区且资源配置可用时才显示当地号码。加载失败回退通用文案，保留草稿，并同时提供“查看帮助”和“返回继续编辑”。

### 倾听邀请状态机

| State | User-facing behavior |
|---|---|
| `pending` | 已消费 1 金币并占用名额；投递者可接受/拒绝，邀请者只能等待、不可撤回；24 小时后过期 |
| `accepted` | 创建唯一会话；继续占用名额 |
| `rejected` / `expired` | 金币不退，释放名额；终态只读。历史 `cancelled` 仅兼容展示 |
| `blocked` before accept | 金币不退，释放名额并从双方列表隐藏 |
| block after accept | 不退款、不释放名额；旧会话永久只读。解除只恢复未来内容可见性，重新聊天必须通过新邀请与双向同意 |

## Interaction Primitives

- Tap 执行；长按保留给系统选择文本，不隐藏关键操作。
- 下拉刷新仅用于 Discover、Messages、Profile 明细；不会清空现有内容。
- 返回：Compose 有草稿时确认；Chat 正常返回 Messages；退出登录后无法返回 Main。
- 键盘：iOS 使用 padding 行为，Android 设备验证；点击列表空白关闭键盘，发送栏叠加 bottom inset。
- Web：浏览器返回与 URL 刷新保持当前 surface；交互不依赖 hover 或滑动手势。
- **禁止：** 无限滚动、热榜、摇一摇随机匹配、隐藏式扣币、自动进入私聊、连续模态栈。

## Accessibility Floor

- 关键触控目标 iOS ≥ 44pt、Android ≥ 48dp；Web 有可见 focus ring。
- VoiceOver / TalkBack 标签包含角色和状态，例如“同城筛选，已选中”“倾听邀请，等待回应”。
- 动态文字放大后主操作和安全文案不截断；必要时页面滚动，不压缩字体。
- 颜色不是唯一状态信号；错误、成功、pending 同时提供文案或图标。
- 焦点顺序与视觉阅读顺序一致；错误出现后焦点移动到摘要或首个错误字段。
- Reduce Motion 时取消位移和缩放，只保留即时状态变化。
- 200% 字体下按钮可增高，安全/错误/金币/退款/邀请状态不得 `numberOfLines` 截断；卡片摘要可截断但详情必须完整可达。
- Report modal 在原生声明 modal/heading，Web 使用 focus trap 与 Escape；pending/received/failed 通过可访问 live region 播报。

## Responsive & Platform

| Surface | Mobile | Web |
|---|---|---|
| App shell | 全宽，安全区内三 Tab | 内容居中，最大宽度 `{spacing.content-max}`，保留底部 Tab 语义 |
| Discover | 单列卡片 | 单列居中；鼠标 hover 仅增强，不承载唯一动作 |
| Compose / Detail | 全屏 Stack | 居中面板但仍为页面 URL，不使用嵌套 modal |
| Chat | 全屏，输入栏跟随键盘 | 最大宽度内固定输入栏，支持键盘焦点和浏览器返回 |

Android 15+ 不依赖固定状态栏高度。根使用 SafeAreaProvider；自定义头部与输入栏使用 insets。Web 配置 linking，并验证直接 URL、刷新、新标签和浏览器返回。

## Inspiration & Anti-patterns

- 借鉴有限回响、主题先行和支持性反馈；不复制公开热度或身份经营。
- 双向同意开启私聊；拒绝是正常终态，不做羞辱性文案。
- 发布前使用“提示 → 可编辑 → 明确违规才阻断”的柔性护栏。
- 举报与屏蔽并行：屏蔽立即保护用户，举报进入治理流程。

## Requirement Trace

| Journey | FRs | Surfaces | Components | Flow |
|---|---|---|---|---|
| UJ-1 小林第一次安全进入树洞 | FR-1–FR-3 | Launch, Login, SafetyGate, Discover | app-header, composer, button-primary, state-panel | Flow 1 |
| UJ-2 阿禾投递一条心事 | FR-7–FR-9 | Discover, Compose | composer, cost-summary, button-primary, state-panel | Flow 2 |
| UJ-3 木木发出一份倾听邀请 | FR-4–FR-6, FR-10–FR-12 | Discover, PostDetail, Messages | filter-chips, hollow-card, composer, cost-summary, invitation-card | Flow 3 |
| UJ-4 阿禾接受并继续一段可控对话 | FR-13–FR-16, FR-20–FR-22 | Messages, Chat, Report | invitation-card, conversation-row, message-bubble, message-composer, safety-menu | Flow 4–5 |
| UJ-5 小林理解自己的账户与金币 | FR-17–FR-19 | Profile, EditProfile, SafetyCenter | app-header, hollow-card, state-panel, button-secondary | Flow 6 |

## Key Flows

### Flow 1 — 小林第一次安全进入

1. 小林打开 App，Launch 恢复状态。
2. 无会话，进入 Welcome；理解这是同伴倾听而非治疗。
3. 输入演示手机号与验证码，按钮 pending。
4. 首次进入 Safety Gate，确认 18+、匿名范围和社区约定。
5. **Climax：** Discover 展示“想说点什么 / 安静听一听”双入口，小林明确知道下一步能做什么。

### Flow 2 — 阿禾投递一条心事

1. 阿禾从 Discover 点击投递。
2. 选择主题“关系”和偏好“只想被听见”。
3. 输入正文，看到字数、匿名范围与回应名额成本。
4. 提交时禁用按钮；失败保留草稿。
5. **Climax：** 成功反馈说明“已放进树洞，收到倾听邀请后会出现在消息里”。

Failure: 余额不足或网络失败时，费用摘要/页面错误解释原因，草稿保留并可重试。

### Flow 3 — 木木发出一份倾听邀请

1. 木木选择主题筛选并打开一条树洞。
2. 详情显示回应偏好、剩余名额和 1 金币成本。
3. 木木写一段回应，确认“对方接受后才能聊天”。
4. 请求原子创建 pending 邀请。
5. **Climax：** 页面显示等待接受、24 小时过期与金币不退规则；没有误以为已进入私聊。

Failure: 金币不足给出余额去向；名额被并发占满返回 409，刷新详情但保留回应草稿。

### Flow 4 — 阿禾接受并继续一段可控对话

1. Messages 顶部显示待处理邀请。
2. 阿禾阅读关联树洞与首条回应，点击接受。
3. 会话创建并进入 Chat，双方消息归属正确。
4. 发送失败时正文保留并可重试。
5. **Climax：** 阿禾收到清晰“已送达”，同时随时可打开安全出口。

Failure: 接受邀请时状态已变化则刷新邀请；发送失败在对应消息原位重试，不退回空白输入框。

### Flow 5 — 阿禾结束不舒服的互动

1. 阿禾在 Chat 打开安全菜单。
2. 选择屏蔽，确认会话将只读、双方不再互相出现。
3. 系统立即阻止新消息并显示屏蔽状态；旧会话永久只读，解除不会自动复聊。
4. 阿禾可另行举报，选择原因并提交。
5. **Climax：** 阿禾回到 Messages，不再收到对方互动；Safety Center 可管理屏蔽。

Failure: 屏蔽请求失败时保持 SafetyMenu 打开并聚焦错误；举报失败保留原因和说明，可离线后重试。

### Flow 6 — 小林理解自己的账户与金币

1. 小林打开 Profile，看见匿名身份卡和最新金币余额。
2. 金币卡解释每日刷新与最近三条明细；账本失败只影响该区块。
3. 小林进入 EditProfile，修改昵称并保存。
4. 返回 Profile 后资料和余额立即一致；Safety Center 与退出入口清晰可达。
5. **Climax：** 小林能说清金币从哪里来、花到哪里，并知道如何退出和管理安全设置。

Failure: 资料保存失败时保留字段并聚焦错误；退出确认后清除 token、条款会话态和本地草稿，reset 到 Login。

DESIGN.md 与 EXPERIENCE.md 在任何 mockup、wireframe 或 import 冲突时优先；本轮 Headless Fast Path 未生成视觉附件，所有 IA surface 均标记为 spine-only，由实现与自动截图验证布局。

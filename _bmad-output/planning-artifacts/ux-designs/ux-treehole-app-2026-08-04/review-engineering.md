# UX Engineering Review — Quiet Hollow

- **对象：** `DESIGN.md`、`EXPERIENCE.md`
- **代码基线：** Expo 57 / React Native 0.86 / React Navigation 7，现有 7 screens
- **Verdict：** **CONDITIONAL GO — 可进入架构与 stories 拆分，但不建议直接并行实现全部 UI。** 视觉方向、IA、关键流程、安全语义和跨平台原则清晰；在 UI 开工前需先关闭组件双合同、路由合同和逐屏状态矩阵三项 High，否则 stories 会各自补规则并产生重复组件、返回栈差异和错误态漂移。

## 1. 工程映射总览

现有代码可保留根 Native Stack + Main Bottom Tabs，但多数 surface 需要新增或拆分。推荐的最小路由映射如下；具体命名可由架构调整，语义应保持：

| UX surface | 现有代码 | 建议工程落点 | Story readiness |
|---|---|---|---|
| Launch | 无；App 固定从 Home 启动 | `SessionProvider` + 启动恢复屏/条件导航 | 需 session 状态合同 |
| Welcome / Login | `HomeScreen` | 重构 `LoginScreen` | 基本可拆 |
| Safety Gate | `GateScreen` | 保留并增加条款版本、恢复、帮助入口 | 基本可拆 |
| Discover | `TreeholeScreen` | 重构为 `DiscoverScreen` | 需卡片 view-model/状态矩阵 |
| Compose | `PostScreen(mode=create)` | 拆为 `ComposeScreen` | 需草稿、费用、字段错误合同 |
| Post Detail | `PostScreen(mode=fish)` 的一部分 | 新建 `PostDetailScreen` | 需 `postId`、404/409 与邀请状态 |
| Messages | `ConversationsScreen` | 重构为邀请区 + 会话区 | 需两个分区的独立状态 |
| Chat | `ChatScreen` | 重构；保留 `conversationId` | 需分页/发送/屏蔽状态合同 |
| Profile | `ProfileScreen` | 重构为入口聚合页 | 需资料/余额/账本部分失败策略 |
| Edit Profile | 无 | 新建 `EditProfileScreen` | 需字段枚举/校验合同 |
| Safety Center | 无 | 新建 `SafetyCenterScreen` | 需 block list 与解除语义 |
| Report Sheet | 无 UI | 共享 modal/sheet flow | 需 sheet 替换与焦点合同 |

## 2. High findings

### [High] H1 — DESIGN 与 EXPERIENCE 的组件“双合同”没有闭合

两份文档对同一组件库使用了不同名称和不同覆盖范围，无法直接转成一个 `src/components/` backlog：

- 仅在 EXPERIENCE 出现：`AppHeader`、`CostSummary`、`ConversationRow`、`MessageComposer`。
- 仅在 DESIGN 出现：`PrimaryButton`、`SecondaryButton`、`TextField`、`Toast`、`MessageBubble`。
- 名称漂移：`FilterChip` / `FilterChips`、`SafetySheet` / `SafetyMenu`、`TextField / Composer` / `Composer`。
- DESIGN frontmatter 的 `components` token 只定义 button/card/chip/input/message bubble；正文又增加 StatePanel、Toast、InvitationCard、SafetySheet，但没有对应 frontmatter component token。

**影响：** 组件 story 无法同时 source-extract 视觉与行为规则；Compose、Post Detail 和 Chat 很可能各自复制按钮、输入和错误反馈。

**关闭条件：** 建立单一 canonical component inventory，每个名字在 DESIGN.Components 有视觉行、在 EXPERIENCE.Component Patterns 有行为行；明确哪些是 primitive、compound、screen-only。建议至少固定：`AppHeader`、`PrimaryButton`、`SecondaryButton`、`TextField`、`Composer`、`FilterChip`、`HollowCard`、`CostSummary`、`StatePanel`、`Toast`、`InvitationCard`、`ConversationRow`、`MessageBubble`、`MessageComposer`、`SafetySheet`。

### [High] H2 — IA 缺少可编码的 route/param/guard/back 合同

EXPERIENCE 明确了 12 个 surface 和大体层级，但只明确 Compose/Post Detail/Chat 位于 Tab 外；仍缺：

- route 名称和稳定参数；按项目上下文，详情只能传 `postId`，聊天传 `conversationId`，举报传 `targetType + targetId`，不能继续传完整 `post` 对象。
- Launch 是真实 route 还是 session provider 的 splash state；认证切换时如何 reset stack。
- `Edit Profile`、`Safety Center` 属于 root stack 还是 Profile nested stack。
- Web linking 的 path pattern、缺失/非法参数、直接 URL、登录后 redirect-back 行为。
- `SafetyMenu → Report Sheet` 如何遵守“不叠两层弹层”：关闭并替换、同一 sheet 内 step，还是导航到独立 modal route。
- block 后 Chat 返回 Messages 时，历史只读 ConversationRow 是否保留；Flow 5 的“双方不再互相出现”容易被实现为把历史会话隐藏，和 PRD/状态机冲突。

**关闭条件：** 架构或 EXPERIENCE 补 route table：route、navigator、params、auth guard、entry、success destination、back/reset、web path。该表应成为 navigation story 的验收源。

### [High] H3 — 通用 State Patterns 未落到逐 surface 的状态集合

全局表覆盖 401/404/409/422/offline 等重要模式，但 screen stories 仍不知道每个页面必须实现哪些组合状态：

- Discover：cold load、refresh、filter transition、空结果、不可用筛选、旧响应、自己的/已邀请/已满卡片。
- Compose：草稿恢复、离开确认、余额不足、联系方式提示、字段 422、提交幂等重放、发布成功。
- Post Detail：missing param、404、自己的内容、已邀请、已满、金币不足、pending、409 后刷新、邀请成功等待。
- Messages：邀请分区与会话分区需要独立 loading/empty/error/refresh；不能用一个全屏空态覆盖另一分区已有数据。
- Chat：首次加载、加载更早、空会话、发送 pending/sent/failed/retry、offline、409/404、block readonly、解除后恢复、失焦停轮询。
- Profile：profile、coin refresh、ledger 三请求部分失败；现有实现已会显示刷新前旧余额。
- Report Sheet：选择原因、可选说明、pending、422、429、成功回执、关闭后焦点恢复。

**影响：** “所有页面有完整状态”无法转成 story AC，且不同页面会重复发明 StatePanel 行为。

**关闭条件：** 增加 surface × state matrix，并对每格标 `full-page / inline / preserve-content / disabled / retry / navigate`。允许 architecture/stories 承接，但必须在首个对应 screen 开发前完成。

### [High] H4 — token 形态与动态文字要求存在 React Native 实现冲突

- frontmatter 使用 `36px`、`52px`、`680px` 字符串；React Native 原生 style 需要 number，Web 才接受 CSS 长度。若直接镜像 token，会导致平台分叉或运行错误。
- `fontFamily: 'System'` 不应无条件下发到 Android/Web；React Native 继承平台系统字体更可靠，需定义 platform adapter 或省略策略。
- `fontWeight: '650'` 不是各平台系统字体均可靠支持的权重，应回退到受支持权重并验证实际字体。
- Button 使用固定 `height: 52px/48px`，但 EXPERIENCE 要求动态文字放大不截断。工程上应是 `minHeight` + vertical padding，允许高度增长。
- DESIGN 只说状态色要满足文案/图标共现，没有列出 load-bearing foreground/background 对的对比度证据；`support` 语义尤其缺明确 foreground。

**关闭条件：** 设计 token story 定义 canonical JS number tokens、Web adapter、字体 fallback、`minHeight` 策略和经验证的文字/背景组合。不要让每个 StyleSheet 自行解析 `px`。

## 3. Medium findings

### [Medium] M1 — Bottom sheet / Toast / icons 没有依赖与平台策略

当前依赖中没有显式 bottom-sheet、toast 或 icon 组件库。Expo 可能提供可用生态能力，但实现前必须按 Expo 57 精确文档选型。若用 React Native core `Modal` 自建 SafetySheet，还需补 Web focus trap、Escape、Android back、焦点恢复和 safe-area 行为；Toast 需 VoiceOver/TalkBack announcement，不能只是绝对定位 View。

### [Medium] M2 — Filter 切换行为需要“陈旧内容”提示

EXPERIENCE 要求选中 chip 立即变化，同时保留旧列表直到新结果到达。此时 chip 语义与当前列表数据可能短暂不一致。应显示 inline refreshing/skeleton overlay 或延迟选中提交，且错误后明确列表属于旧筛选，避免误导。

### [Medium] M3 — Key flows 的失败路径覆盖不足

Flow 2/4 有失败片段，但 Flow 1 缺登录失败/条款持久化失败，Flow 3 缺金币不足/最后名额竞争/409，Flow 5 缺 block/report 失败和离线。建议每个 journey story 至少引用一个恢复路径，并将 401/404/409/422 映射到具体 flow beat。

### [Medium] M4 — 没有 key-screen visual reference

目录只有两个 spine，没有 mockups/wireframes。DESIGN + EXPERIENCE 足以指导 primitive，但 Messages 双分区、Compose 成本层、Chat 安全出口、SafetySheet 等布局驱动行为仍会留给工程自行解释。至少为 Compose、Messages、Chat/SafetySheet 提供一个布局参考，或明确标记“spine-only，工程可自行布局”。

### [Medium] M5 — 草稿持久化边界不清楚

“保留草稿”未区分 React state、导航期内、App 重启后持久化；Compose 与 invitation opening reply 是否各自按 post/user 隔离也未定义。stories 需明确持久化级别、清除时点、敏感正文是否写 AsyncStorage，以及受控原型 reset 是否清除本地草稿。

## 4. 可实现性建议

### 4.1 建议目录边界

```text
src/
  components/
    primitives/       # Button, TextField, Chip, Toast
    feedback/         # StatePanel, inline errors
    content/          # HollowCard, InvitationCard, ConversationRow
    chat/             # MessageBubble, MessageComposer
    safety/           # SafetySheet / Report flow
  navigation/         # Root/Auth/Main linking + guards
  screens/            # 12 IA surfaces
  services/           # normalized API + stable error codes
  session/            # token/user/age agreement single source
  theme/              # JS-native tokens + web adapters
  hooks/              # focused query, draft, safe async write
```

这不是强制架构，但能避免把新的状态/样式继续堆进 screen 文件。

### 4.2 建议 story 切片顺序

1. **Theme + primitives：** token adapter、Button/TextField/Chip/StatePanel、safe area、accessibility。
2. **Navigation/session shell：** Launch/Auth/Main、route table、linking、401 reset。
3. **Discover vertical slice：** AppHeader、FilterChip、HollowCard、逐屏状态。
4. **Compose vertical slice：** Composer、CostSummary、草稿、422/409、费用确认。
5. **Invitation vertical slice：** Post Detail、InvitationCard、等待/退款状态。
6. **Messages/Chat slice：** 双分区、ConversationRow、分页、发送状态、焦点轮询。
7. **Safety/Profile slice：** SafetySheet/Report、block、Edit Profile、Safety Center、ledger。
8. **Platform hardening：** Web linking/focus、Android back/keyboard、iOS safe area/dynamic type、三端冒烟。

每个 slice 必须同时交付 UI、service contract、loading/empty/error/401/409/422、accessibility 和最小行为验证；不要按“先画完全部 screen、后补状态”的方式拆分。

## 5. Gate

### 可直接进入架构/epics

- IA surface 数量与主导航层级。
- 品牌方向、颜色意图、排版层级和低刺激原则。
- 五条关键 flow 及邀请/block 核心行为。
- safe area、键盘、动态文字、Web linking、非 hover 依赖等平台原则。

### UI 开发前必须关闭

1. canonical component inventory（H1）。
2. route/param/guard/back/linking table（H2）。
3. 首个被开发 surface 的完整 state matrix（H3）。
4. React Native token adapter 与动态文字冲突（H4）。

**最终判定：** `GO for architecture and story creation / HOLD direct multi-screen implementation until H1–H4 are assigned and closed in foundation stories.`

- Critical：0
- High：4
- Medium：5

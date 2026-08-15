# Spine Pair Review — treehole-app / Quiet Hollow

## Overall verdict

两份 spine 已形成清楚、克制且适合匿名倾诉产品的视觉与交互方向；DESIGN.md 的 token 基础、EXPERIENCE.md 的 IA、邀请状态机、平台约束和核心四段旅程都可用。当前整体仍为 **thin**：组件在两份 spine 间没有形成一一对应合同，UJ-5 未进入 Key Flows，多处关键 surface 只有全局状态原则而缺少具体状态，以及 project-context source 路径失效；这些问题会让架构和 story-dev 无法稳定 source-extract，应在开发前修复。

## 1. Flow coverage — thin

来源 PRD 定义 UJ-1–UJ-5。EXPERIENCE.md Key Flows 覆盖首次进入、投递、发送邀请、接受/聊天，并额外加入“结束不舒服互动”；每条现有 flow 都有具名主人公、编号步骤和明确 climax。Flow 1–4 分别与 UJ-1–UJ-4 的主要 happy path 对应，但 UJ-5 的账户/金币理解旅程完全缺失，且适用的失败分支大多仅散落在步骤里，没有形成可提取的 failure path。

### Findings

- **high** UJ-5 没有 Key Flow（EXPERIENCE.md「Key Flows」；PRD §2.3 UJ-5）— “小林理解自己的账户与金币”要求覆盖匿名身份、余额、每日刷新、明细、资料编辑、帮助与退出；当前没有任何 flow 落到 Profile / Edit Profile / 金币明细的完整任务。*Fix:* 新增同名、具名主人公的 Flow 6，包含进入 Profile、理解余额与明细、一次编辑或退出动作、climax，以及账本/保存失败路径。
- **medium** 关键失败路径没有按 flow 明示（EXPERIENCE.md Flow 1、3、5）— Flow 1 没有认证失败、协议未确认或会话恢复失败路径；Flow 3 没有金币不足、名额耗尽或 409 冲突路径；Flow 5 没有屏蔽/举报提交失败后的安全降级。全局 State Patterns 不能替代旅程中的具体恢复结果。*Fix:* 为每条适用 flow 加 `Failure:` 段，引用对应状态和用户最终落点。

## 2. Token completeness — adequate

DESIGN.md frontmatter 含必需的 `name`、`description`，颜色 token 均为 hex，typography/rounded/spacing 类型基本符合 design-md spec。正文和 EXPERIENCE.md 使用的 `{colors.*}`、`{rounded.*}`、`{spacing.*}` 与 `{components.chip-active}` 引用均能解析；`{spacing.content-max}` 的跨 spine 引用也有效。未发现缺失 hex 的 critical 问题。

### Findings

- **medium** 承重颜色组合没有声明对比度目标（DESIGN.md「Colors」「Components」；EXPERIENCE.md「Accessibility Floor」）— 体验 spine 声明“视觉对比由 DESIGN.md 负责”，但 DESIGN.md 没有规定正文、muted text、主按钮、状态色/soft surface 和 focus ring 的 WCAG 目标或验证结果。*Fix:* 在 Colors 中列出承重前景/背景组合及最低 WCAG 2.2 AA 阈值；大字例外要写明，focus indicator 单独验证。
- **medium** `typography.heading.fontWeight: '650'` 的跨平台落地不确定（DESIGN.md frontmatter `typography.heading`）— System 字体在不同 RN 平台是否支持 650 权重并不一致，可能被取整或回退，导致视觉 contract 不稳定。*Fix:* 改为经 iOS/Android/Web 验证的系统字重（通常 600/700），或用平台语义 `note` 明确映射。

## 3. Component coverage — broken

两份 spine 都有组件表，但只有 `HollowCard`、`Composer`、`InvitationCard`、`StatePanel` 能较明确地在视觉与行为层对应。其余组件名称和边界大量分叉，无法满足“每个组件在 DESIGN.md.Components 有视觉规范、在 EXPERIENCE.md.Component Patterns 有行为规范”的双合同要求；DESIGN frontmatter 的机器可读 component keys 又采用第三套命名。

### Findings

- **high** 组件双合同没有一一对应（DESIGN.md「Components」及 frontmatter `components`；EXPERIENCE.md「Component Patterns」）— `AppHeader`、`CostSummary`、`ConversationRow`、`MessageComposer`、`SafetyMenu` 缺视觉行；`PrimaryButton`、`SecondaryButton`、`FilterChip`、`TextField`、`Toast`、`MessageBubble`、`SafetySheet` 缺行为行；`FilterChip/FilterChips`、`MessageBubble/MessageComposer`、`SafetySheet/SafetyMenu` 可能是同一概念却名称不同。frontmatter 又使用 `button-primary`、`card`、`chip-active`、`message-mine` 等无法直接映射的键。*Fix:* 建立单一 canonical component inventory；两份正文用完全相同名称逐行对应，并让 frontmatter key 明确从 canonical 名称派生。若一个视觉部件只是 variant（如 mine/other message），在同一 `MessageBubble` 行中定义 variants。

## 4. State coverage — thin

EXPERIENCE.md 有一套很好的全局状态语言，覆盖 initial loading、refreshing、empty、recoverable error、401、404/authorization、409、422、pending、success、offline；邀请状态机也比一般 UX spine 更完整。但 rubric 要求逐 IA surface 验证状态。当前 generic table 没有说明每个 surface 实际适用哪些状态、文案与恢复动作，多个高影响 surface 因而仍无可实现合同。

### Findings

- **high** 多个 IA surface 缺少自身的承重状态（EXPERIENCE.md「Information Architecture」「State Patterns」）— Welcome/Login 缺验证码错误、限流和演示服务不可用；Safety Gate 缺未勾选与条款版本变化；Compose 缺余额不足、联系方式提示/阻断；Post Detail 缺自己的内容、已邀请、已满；Profile/金币明细与 Safety Center 缺 empty/error/unblock；Report Sheet 缺校验、pending、离线/失败和重复举报结果。*Fix:* 新增 `Surface × cold/empty/error/offline/permission/domain-state × treatment/action` 矩阵，至少覆盖全部 12 个 IA surfaces。
- **medium** 全局 StatePanel 与领域状态的归属不够明确（EXPERIENCE.md「Component Patterns」「State Patterns」）— `StatePanel` 被定义为全局 loading/empty/error，但 invitation conflict、余额不足、只读屏蔽、举报受理等状态不应都渲染成同一种面板；下游难以判断页面内、字段内、卡片内或 toast 的承载位置。*Fix:* 为每类状态指定呈现层级（surface / inline field / card / composer / toast / sheet）和焦点移动规则。

## 5. Visual reference coverage — adequate

UX workspace 中不存在 `mockups/`、`wireframes/` 或 `imports/` 文件，因此没有孤儿视觉文件或未解析的 inline link。两份 spine 当前是纯文本合同，允许下游从表格实现，但尚未显式声明未来视觉产物与 spine 冲突时以 spine 为准。

### Findings

- **low** 缺少一次性 “spines win on conflict” 声明（DESIGN.md / EXPERIENCE.md）— 当前只说 DESIGN.md 是视觉身份唯一来源，没有覆盖未来 mockup、wireframe 或 import 与两份 spine 冲突的优先级。*Fix:* 在 Foundation 或两份文件共同引用的位置声明 `DESIGN.md + EXPERIENCE.md win on conflict with mockups, wireframes, and imports`。

## 6. Bloat & overspecification — strong

两份文档篇幅克制，DESIGN.md 用 token 与组件规则承载视觉决策，EXPERIENCE.md 用 IA、状态表、交互原语和 flows 承载行为，没有复制完整 persona、FR 列表或 PRD 范围。邀请状态机和平台差异属于下游必需信息，不是过度规格；品牌比喻也直接约束颜色、动效、热榜和庆祝反馈，并非装饰性叙述。

## 7. Inheritance discipline — broken

PRD source 能解析，但 project-context source 不能解析。Key Flow 名称没有全部逐字继承 UJ 名称，需求 ID/名称也未保留为可追踪引用。更严重的组件命名漂移已使两份 spine 无法互相 join。虽然现有 token cross-reference 均有效，这不足以抵消来源和命名合同的断裂。

### Findings

- **high** `project-context.md` source 路径失效（DESIGN.md / EXPERIENCE.md frontmatter `sources`）— 从 UX workspace 解析 `../../../../project-context.md` 会落到仓库根 `project-context.md`，该文件不存在；实际文件是 `_bmad-output/project-context.md`，相对路径应少上移一级。*Fix:* 两份 frontmatter 改为 `../../../project-context.md`，并在验证中检查每个 source 可读取。
- **high** UJ 名称未逐字继承且 requirement trace 缺失（EXPERIENCE.md「Key Flows」；PRD §2.3、§5）— Flow 2 将“阿禾投递一条心事”改为“阿禾投递心事”，Flow 3 将“发出一份”改为“发送”，Flow 4 将“接受并继续一段可控对话”缩为“接受并聊天”，UJ-5 完全缺失；FR 名称/ID 也没有进入对应 flow 或 coverage map。*Fix:* Key Flow 标题逐字使用来源 UJ 名称，并增加 UJ/FR → surface/component/state/flow 的轻量追踪表；不要在 spine 中复述 FR 正文。

## 8. Shape fit — strong

DESIGN.md 按 Brand & Style → Colors → Typography → Layout & Spacing → Elevation & Depth → Shapes → Components → Do's and Don'ts 的 canonical 顺序组织。EXPERIENCE.md 具备全部默认章节；因为产品横跨移动与 Web，Responsive & Platform 正确出现；因为上游研究提到参考产品和反模式，Inspiration & Anti-patterns 也合理出现。邀请状态机是匿名一对一产品的承重领域章节，值得保留。文档保持 draft 与当前仍在 validation 的阶段一致。

## Mechanical notes

- **Sources：** `../../prds/prd-treehole-app-2026-08-04/prd.md` 可解析；`../../../../project-context.md` 不可解析，应为 `../../../project-context.md`。
- **Token references：** 检查到的 `{colors.*}`、`{rounded.*}`、`{spacing.*}`、`{components.chip-active}` 均有定义；没有缺失 hex 的颜色 token。
- **Component naming：** `FilterChip/FilterChips`、`MessageBubble/MessageComposer`、`SafetySheet/SafetyMenu` 漂移；frontmatter component keys 与正文又不一致。
- **Flow naming：** Flow 1 与 UJ-1 同名；Flow 2–4 非逐字继承；UJ-5 缺失；Flow 5 是合理新增安全旅程。
- **Visual artifacts：** workspace 中没有 `mockups/`、`wireframes/`、`imports/` 文件，无 orphan。
- **Mermaid：** 两份 spine 没有 Mermaid block，因此不存在语法问题。
- **Finding counts：** critical 0 · high 5 · medium 4 · low 1。

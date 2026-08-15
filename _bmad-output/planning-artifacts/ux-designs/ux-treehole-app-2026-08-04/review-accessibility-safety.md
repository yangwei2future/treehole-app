# Quiet Hollow UX Review：Accessibility & Safety

审查日期：2026-08-04  
审查对象：`DESIGN.md`、`EXPERIENCE.md`  
结论：**CONDITIONAL GO — 信息架构与安全方向可进入实现，但需关闭 5 项 High，并把可访问性要求变成可测试合同。**

## Executive assessment

设计已经建立了良好的基础：不依赖颜色传递状态、定义移动端触控下限、考虑 VoiceOver/TalkBack、动态文字、Reduce Motion、键盘和安全区；邀请只有接受后才聊天，屏蔽和举报分离，危机文案不承诺实时保障。这些都应保留。

目前没有阻止受控原型继续的 Critical，但文档仍存在 5 项 High。其中最重要的是：解除屏蔽会自动恢复发送，破坏了“同意可撤回”；固定按钮高度与固定行高和动态字体目标冲突；举报与危机流程只有入口，没有完整可访问状态。

## Findings

### 1. [High] 解除屏蔽自动恢复聊天，破坏双向同意

**位置**：`EXPERIENCE.md` → 倾听邀请状态机、Flow 5。

`block after accept` 当前写为“解除后双方均未屏蔽才恢复发送”。解除屏蔽只是撤销安全限制，不应被视为重新同意对话；否则一方可能只是想管理屏蔽名单，却意外重新开放旧会话。文档也未区分“退出会话”和“屏蔽用户”的状态。

**要求**

- 邀请和会话使用独立状态：邀请 `pending/accepted/...`；会话至少 `active/exited/blocked`。
- 屏蔽后会话只读；解除屏蔽不自动恢复发送、不恢复旧邀请。
- 若要重开，需要明确的“请求重新开始”与对方再次接受；受控原型也可更简单地规定旧会话永不重开。
- 屏蔽确认文案应为：“屏蔽后，你们无法互相发送消息或发起邀请。历史对话会保留为只读。解除屏蔽不会自动恢复聊天。”
- 安全菜单中的“退出会话”“屏蔽”“举报”分别说明后果，不能合并成同一个危险动作。

**验收**：屏蔽 → 解除 → 打开历史会话后，composer 仍不可发送；必须有新的双向同意事件才能恢复。

### 2. [High] 动态字体承诺与固定组件高度/行高冲突

**位置**：`DESIGN.md` frontmatter、Typography、Components；`EXPERIENCE.md` → Accessibility Floor。

设计 token 将按钮写成固定 `height: 52px/48px`，所有文字使用固定字号和行高。虽然正文说“动态文字放大后不截断”，但没有规定组件如何增高、哪些文本禁止限行、最大字号下布局如何重排。固定高度很容易在 iOS Larger Accessibility Sizes 或 Android 大字体下裁切标签和安全文案。WCAG 2.2 要求文字放大至 200% 仍不丢失内容或功能。[WCAG 2.2 Resize Text](https://www.w3.org/TR/WCAG22/#resize-text)

**要求**

- Button token 改为 `minHeight`，用上下 padding 撑开；文字换行时允许按钮增高，禁止固定 height。
- React Native 文本默认 `allowFontScaling=true`；不得为“保版式”关闭缩放，不设置过低 `maxFontSizeMultiplier`。
- 安全文案、错误、金币/退款结果、邀请状态、按钮标签禁用 `numberOfLines` 截断；卡片摘要可以截断，但详情必须完整可达。
- `lineHeight` 必须随字号档位缩放，不能把 16/24、14/20 当成不可变像素盒。
- 200% 字体、粗体文本、横屏和 320pt 窄屏下，Compose、InvitationCard、SafetySheet、Chat composer 都必须能滚动/重排，不横向溢出。
- Tab 标签大字体时不得被图标挤掉；必要时允许两行或使用平台可访问标签而保留清晰可见文本。

**验收**：iOS 最大 Accessibility Size、Android font size 200%、Web 200% zoom 下完成登录、投递、接受/拒绝、举报和屏蔽，不丢文字或动作。

### 3. [High] 举报与屏蔽缺少完整的可访问状态与失败恢复

**位置**：`DESIGN.md` → SafetySheet；`EXPERIENCE.md` → SafetyMenu、Report Sheet、Flow 5。

目前只定义“选择原因、说明后果、提交”，没有定义举报原因列表、可选说明、提交 pending、失败重试、成功回执、证据范围，以及是否同时屏蔽。SafetySheet 也没有屏幕阅读器弹层语义、初始焦点、关闭后焦点恢复、Web focus trap/Escape 行为。关键安全操作若仅 Toast 成功，会被 TalkBack/VoiceOver 漏读。

**要求**

- 举报流程状态：`reason → optional detail → review → submitting → received | failed`；失败保留选择和说明。
- 原因至少覆盖骚扰/威胁、色情、仇恨、泄露身份或联系方式、疑似未成年人风险、自伤/即时危险、垃圾内容、其他；允许举报帖子、邀请、单条消息和用户。
- 举报与屏蔽独立：提交后可提供“同时屏蔽”选项，但不默认替用户决定；屏蔽无需先举报。
- 成功页只承诺“已收到”，提供举报编号，不承诺实时人工处置或透露处罚细节。
- 原型证据只保存必要对象快照；UI 说明哪些内容会随举报提交，避免意外上传整段私聊。
- 原生弹层声明 modal/heading；打开后焦点到标题，关闭后回到触发按钮；Web 限制焦点在弹层内并支持 Escape。
- pending/成功/失败使用屏幕阅读器可感知的 live announcement；React Native 提供 `accessibilityLiveRegion` 等能力。[React Native Accessibility](https://reactnative.dev/docs/accessibility)

**验收**：只用 VoiceOver/TalkBack 和只用 Web 键盘均能完成举报、失败重试和屏蔽，焦点不丢失、不落到遮罩后内容。

### 4. [High] 危机文案硬编码 `110/120`，与“地区化”和 Web 兼容目标冲突

**位置**：`EXPERIENCE.md` → Voice and Tone；Safety Gate、Safety Center。

“联系当地急救、110 或 120”只适用于特定地区，但 Foundation 同时要求 iOS/Android/Web 完整兼容，PRD 尚未确定正式上线地区。对地区未知的用户展示具体号码可能造成危险误导。当前也没有定义危机提示从哪里触发、用户如何返回、是否保留草稿、资源不可用时如何降级。

**要求**

- 受控原型默认文案：“如果你或他人正处于即时危险，请立即联系你所在地的紧急服务。这里不是实时监控或危机救援服务。”
- 只有已明确选择/确认中国大陆地区时才显示 `110/120`；不得只靠设备语言猜测且不给修改入口。
- 危机提示必须保留草稿，有“查看帮助”和“返回继续编辑”两个清晰动作；不得用不可关闭 modal 锁住用户。
- 资源加载失败时退化为通用当地紧急服务提示，不能显示空白页或过期号码。
- 自伤/危险文案不作为唯一举报理由；用户可单独求助、单独举报或二者都做，不承诺 App 自动联系警方或实时干预。

**验收**：未知地区、明确中国大陆、资源加载失败三种状态都有真实、完整、可返回的文案，草稿始终保留。

### 5. [High] 颜色与控件边界尚未全部达到可测对比度

**位置**：`DESIGN.md` → colors、Components。

按现有 token 计算：`support #C77D55` 在白色上的对比度约 **3.23:1**，不满足普通文本 4.5:1；`border #E5E1EA` 在白色上约 **1.29:1**，不足以单独承担输入框、筛选或状态控件的可辨识边界。主紫/白约 5.49:1，正文、muted、成功、警告、危险文本组合通过普通文本 4.5:1。

WCAG 2.2 普通文本至少 4.5:1；承载控件状态/边界的非文本视觉信息通常需要 3:1。[WCAG Text Contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum)、[WCAG 2.2 Non-text Contrast](https://www.w3.org/TR/WCAG22/#non-text-contrast)

**要求**

- `support` 若用于 14–18px 邀请/回应文字，换为更深色；当前颜色仅可作为大面积装饰或与深色正文组合的背景语义。
- input、chip、checkbox、radio、focus、错误边界定义实际相邻背景并逐状态验证 ≥3:1；不要让 `border` 单独表达可操作区域或选中状态。
- Disabled 控件虽可豁免对比，但仍须有文案/结构解释为何不可用，尤其金币不足、已满、已屏蔽。
- 建立 token 级对比矩阵，覆盖 canvas/surface/surface-soft 三种背景，而非只测白底。

**验收**：自动/人工对比检查覆盖所有文本、边界、图标、focus、错误与选中状态；support 文案和输入框状态无失败。

## Medium improvements

### 键盘与安全区需要从原则变成页面配方

- `KeyboardAvoidingView` 在 iOS/Android 行为不同，官方文档建议两端显式验证 `behavior`，并考虑非零 `keyboardVerticalOffset`。[React Native KeyboardAvoidingView](https://reactnative.dev/docs/keyboardavoidingview)
- Compose/Edit Profile 使用可滚动键盘容器，焦点字段和字段错误应滚动到键盘上方；不要只靠“点击空白关闭键盘”。
- Chat 统一计算 header offset、键盘高度和 bottom inset，避免重复叠加 inset；发送按钮、附件/安全入口（若有）始终可见。
- SafetySheet 在横屏、分屏和大字体下受 top/bottom inset 约束，内容区滚动，确认操作不被 Home Indicator 覆盖。
- Web 固定 composer / bottom tab 不得遮挡键盘焦点；WCAG 2.2 要求获得焦点的组件不被作者创建的粘性区域完全遮挡。[WCAG Focus Not Obscured](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum)

### 屏幕阅读器与异步状态

- Loading 骨架本身隐藏于辅助技术，只播报一次页面加载状态，避免读出每个占位块。
- 筛选切换后播报结果数量；刷新不得把焦点跳回页面顶部。
- 消息发送状态需关联具体消息：“你的消息，发送失败，可重试”，而不只标全局错误。
- Toast 仅用于视觉补充；扣币、退款、邀请终态、屏蔽和举报结果必须留在页面并可再次读取。
- 24 小时邀请过期不能只用相对色彩/倒计时；提供明确到期文案，倒计时不应高频 live announce。

## Required verification matrix

| Area | Minimum verification |
|---|---|
| Dynamic type | iOS 最大辅助字号、Android 200%、Web 200% zoom |
| Screen reader | VoiceOver + TalkBack：Discover → 邀请 → 接受/拒绝 → Chat → 举报/屏蔽 |
| Keyboard | Web 全键盘；原生软键盘：Compose、Profile、Chat、Report detail |
| Safe area | 刘海/灵动岛、Home Indicator、Android edge-to-edge、横屏/分屏 |
| Contrast | token 组合 + 默认/pressed/focused/error/disabled/selected 状态 |
| Safety | pending 前屏蔽退款、accepted 后屏蔽不退款、解除不自动复聊、举报失败保留、危机资源降级 |

## Verdict rationale

Quiet Hollow 的基础体验可以继续实现；现有缺口主要是规格精度，而不是方向错误。实施团队不得把 DESIGN/EXPERIENCE 中的固定高度、自动恢复聊天或硬编码危机号码直接照搬。High 1–4 应在对应故事进入开发前成为明确验收标准，High 5 应在设计 token 落地前修正。

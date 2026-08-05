# Spine Pair Review v2 — treehole-app / Quiet Hollow

## Overall verdict

修订稿整体达到 **adequate**，可以进入架构、stories 与实现：上一版关于 UJ-5、组件双合同、逐屏状态、source 路径和 UJ/FR 追踪的 5 个 high 已全部实质关闭。当前唯一 high 是 DESIGN.md 声明已满足 AA 的若干承重颜色组合实际略低于 4.5:1；调整 token 后即可视为开发就绪，剩余两项 medium 可在交接时顺手收口。

## 1. Flow coverage — adequate

PRD 的 UJ-1–UJ-5 现在分别由 Flow 1–4、6 逐字继承并覆盖，新增 Flow 5 合理承载屏蔽/举报安全旅程；六条 flow 均有具名主人公、编号步骤和 climax。Flow 2–6 对适用故障均给出明确恢复路径。

### Findings

- **medium** Flow 1 仍缺显式失败路径（EXPERIENCE.md「Flow 1 — 小林第一次安全进入」）— UJ-1 明确包含会话恢复、认证失败和协议未确认的恢复要求，而 Flow 1 只有 happy path。*Fix:* 增加 `Failure:`，覆盖恢复失败回 Login、登录失败保留手机号、SafetyGate 保存失败留页重试。

## 2. Token completeness — thin

全部颜色 token 均有 hex，所有 `{path.to.token}` 引用可解析，typography/rounded/spacing 类型可消费，跨平台 typography adapter 也已说明。DESIGN.md 新增了承重组合的 WCAG 2.2 AA 目标，但其中部分实际颜色值没有达到文档宣称的普通文本 4.5:1。

### Findings

- **high** 三个正文/浅底组合未达到所声明的 4.5:1（DESIGN.md frontmatter `colors`、正文「Colors」）— 按 WCAG 相对亮度计算，`success #2F7D64` / `success-soft #E4F3ED` 约 **4.33:1**，`danger #B54848` / `danger-soft #FBE8E8` 约 **4.47:1**，`ink-muted #716B78` / `surface-soft #F0EDF7`（`state-panel`）约 **4.46:1**；它们都低于文档写明的普通文本 ≥ 4.5:1。`warning`/`warning-soft` 约 4.53:1，余量也极小。*Fix:* 调深 success、danger、ink-muted（并给 warning 留合理余量）或调整浅底色，重新记录机器计算值；不要仅依赖四舍五入或大字例外。

## 3. Component coverage — strong

两份 spine 现在共享同一 kebab-case canonical inventory：`app-header`、两类 button、`hollow-card`、`filter-chips`、`composer`、`cost-summary`、`invitation-card`、`conversation-row`、`message-composer`、`message-bubble`、`safety-menu`、`state-panel`、`toast` 均同时具备视觉和行为规则。`chip-active/chip-idle` 与 `message-mine/message-other` 被明确限定为 variant token，不再伪装为独立组件。

## 4. State coverage — strong

Surface State Matrix 覆盖全部 12 个 IA surfaces，并为登录限流、条款、草稿、余额、详情领域状态、消息分区、聊天失败、资料/账本部分失败、屏蔽管理和举报流程给出恢复行为。字段、卡片、surface、触发控件、toast 与可再次读取状态的呈现层级也已明确，邀请状态机和屏蔽前后语义闭合。

## 5. Visual reference coverage — strong

workspace 没有 mockup、wireframe 或 import，因此不存在 orphan。EXPERIENCE.md 末尾已明确两份 spine 在与未来视觉附件冲突时优先，并如实标记本轮所有 surface 为 spine-only。

## 6. Bloat & overspecification — adequate

新增 Route Contract、Surface State Matrix 与 Requirement Trace 都是下游可直接消费的合同，不是 PRD 重述。内容密度有所增加，但匿名 UGC、跨平台路由和事务状态的风险足以支撑这些表格；没有发现需要删除的装饰段落。

## 7. Inheritance discipline — adequate

两份 frontmatter 的 PRD 与 project-context source 均可解析；UJ 名称逐字继承，FR-1–FR-22 在 Requirement Trace 中无缺口；组件名与 token 引用跨 spine 一致。

### Findings

- **medium** IA surface 名称在后续表格中存在轻微漂移（EXPERIENCE.md「Information Architecture」「Route Contract」「Surface State Matrix」「Requirement Trace」）— `Welcome / Login` 后续缩为 `Login`，`Safety Gate` 变为 `SafetyGate`，`Post Detail` 变为 `PostDetail`，`Report Sheet` 变为 `Report`；路由名本可采用代码标识，但当前没有声明显示名与 route key 的映射规范。*Fix:* 在 IA 增加 canonical `routeKey` 列，后续表格统一引用 routeKey；人类可见 surface label 保持另一列。

## 8. Shape fit — strong

DESIGN.md 保持 canonical section 顺序；EXPERIENCE.md 的全部默认章节、移动/Web 响应章节和参考/反模式章节均有存在理由。Route Contract、邀请状态机、举报/危机策略和 Requirement Trace 是该 Brownfield 匿名产品需要的产品特定扩展，Fast Path 下不生成视觉附件的决定也被明确记录。

## Mechanical notes

- `../../prds/prd-treehole-app-2026-08-04/prd.md` 与 `../../../project-context.md` 均可解析。
- 所有 `{colors.*}`、`{rounded.*}`、`{spacing.*}`、`{components.*}` 引用可解析；无缺失 hex。
- UJ-1–UJ-5、FR-1–FR-22 均在 Requirement Trace 中完整覆盖。
- 组件正文与 frontmatter 使用统一 canonical kebab-case；variant token 已说明。
- 无视觉附件、无 orphan、无 Mermaid 语法问题。
- **Finding counts：critical 0 · high 1 · medium 2 · low 0。**

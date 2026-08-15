# Quiet Hollow UX Review v2：Accessibility & Safety

复核日期：2026-08-04  
复核对象：`DESIGN.md`、`EXPERIENCE.md`  
结论：**CONDITIONAL GO — 可继续受控原型实现；Critical 0，High 1。**

## Closed findings

- **双向同意 / 屏蔽：已关闭。** accepted 后屏蔽明确不退款、不释放名额，旧会话永久只读；解除屏蔽不会自动复聊，新对话必须经过新邀请与双向同意。
- **举报：已关闭。** 已定义原因、可选说明、review/submitting/received/failed、失败保留、重复举报编号、最小证据范围、举报与屏蔽独立，以及 modal 焦点恢复、Web focus trap/Escape 和 live announcement。
- **危机降级：已关闭。** 默认使用“所在地紧急服务”通用提示，仅在用户明确选择地区且资源可用时显示号码；加载失败降级、保留草稿并允许返回。
- **颜色对比：已关闭。** 新增 `support-text #7A3F24`；其在 `support-soft` 上约 7.36:1，在白色上约 8.19:1。文档已明确普通文本 ≥4.5:1、控件/焦点 ≥3:1，且低对比 border 不得独自承载状态。
- **组件扩高：部分关闭。** frontmatter 已将主/次按钮改为 `minHeight`，Accessibility Floor 明确 200% 字体下扩高且关键安全文案不可截断。

## Critical

**无。**

## High

### [High] 字体 token 仍可能在动态字号下裁切，且按钮 prose 与 token 冲突

`DESIGN.md` 的 typography 仍把 `lineHeight` 定义为固定 numeric token（例如 body 16/24、label 14/20），没有要求 theme adapter 随系统字体缩放同步计算行高。React Native 中仅保留 `allowFontScaling` 并不能让实现者安全地假定固定 `lineHeight` 会同步扩展；200% 字号下可能出现字形裁切或行间重叠。

同一文件 Components 段仍写“**button-primary — 高 52px**”，与 frontmatter 的 `minHeight: 52px` 冲突，实施者可能照 prose 使用固定高度。

**关闭要求**

- 将 Components 文案改为“最小高度 52px/48px，随文字和 padding 扩高”。
- 明确 React Native adapter 的行高策略：按当前缩放后的字号同比例计算，或不写固定 `lineHeight` 并由平台排版；禁止固定行高裁切动态文字。
- 在 200% 字体下验证中加入 button、chip、Tab label、SafetySheet、InvitationCard 和 Chat composer 的截图/设备证据。

在该项修正前，不应把设计 token 直接机械生成成 React Native styles；它不阻塞数据层和状态机开发，但应在共享设计系统组件落地前关闭。

## Remaining medium verification notes

- 键盘规则仍偏原则性；实现故事需分别验证 iOS padding、Android edge-to-edge/IME、header offset 与 bottom inset 不重复叠加。
- 骨架、筛选结果数、消息发送结果和退款结果的实际屏幕阅读器播报仍需在组件测试中验证，不能仅凭文档通过。
- “旧会话永久只读 + 新邀请重新同意”需要服务端对象级约束，避免旧 conversation ID 被重新置为 active。

## Overall

UX spine 已从“方向正确但状态不足”提升为可实施规格。安全相关的原 High 均已实质关闭；当前唯一 High 是动态字体 token 的残余实现歧义。修正文案和行高策略后，可升级为 **GO（受控原型）**。公开发布仍受 PRD 中 UGC 运营、账户删除、地区化资源与商店审核门禁约束。

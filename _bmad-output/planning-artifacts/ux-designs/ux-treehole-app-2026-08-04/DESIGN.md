---
name: Quiet Hollow
description: 安静、可信、低刺激的匿名倾诉设计系统，温和但不医疗化。
status: final
sources:
  - ../../prds/prd-treehole-app-2026-08-04/prd.md
  - ../../../project-context.md
updated: '2026-08-04'
colors:
  canvas: '#F7F6FA'
  surface: '#FFFFFF'
  surface-soft: '#F0EDF7'
  ink: '#25222B'
  ink-muted: '#665F6D'
  ink-disabled: '#AAA4B1'
  primary: '#6554D9'
  primary-pressed: '#5545BF'
  primary-soft: '#EAE6FF'
  support: '#C77D55'
  support-text: '#7A3F24'
  support-soft: '#FFF0E7'
  success: '#276C56'
  success-soft: '#E4F3ED'
  warning: '#9A6429'
  warning-soft: '#FFF3DF'
  danger: '#A63C3C'
  danger-soft: '#FBE8E8'
  border: '#E5E1EA'
  focus: '#4030B6'
typography:
  display:
    fontFamily: 'System'
    fontSize: 36px
    fontWeight: '700'
    lineHeight: '1.2'
  title:
    fontFamily: 'System'
    fontSize: 24px
    fontWeight: '700'
    lineHeight: '1.3'
  heading:
    fontFamily: 'System'
    fontSize: 18px
    fontWeight: '600'
    lineHeight: '1.4'
  body:
    fontFamily: 'System'
    fontSize: 16px
    fontWeight: '400'
    lineHeight: '1.5'
  label:
    fontFamily: 'System'
    fontSize: 14px
    fontWeight: '600'
    lineHeight: '1.45'
  meta:
    fontFamily: 'System'
    fontSize: 12px
    fontWeight: '400'
    lineHeight: '1.4'
rounded:
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
spacing:
  '1': 4px
  '2': 8px
  '3': 12px
  '4': 16px
  '5': 20px
  '6': 24px
  '7': 32px
  '8': 40px
  screen-gutter: 20px
  content-max: 680px
components:
  app-header:
    background: '{colors.canvas}'
    foreground: '{colors.ink}'
    min-height: 56px
  button-primary:
    background: '{colors.primary}'
    foreground: '#FFFFFF'
    radius: '{rounded.md}'
    minHeight: 52px
  button-secondary:
    background: '{colors.primary-soft}'
    foreground: '{colors.primary}'
    radius: '{rounded.md}'
    minHeight: 48px
  hollow-card:
    background: '{colors.surface}'
    border: '{colors.border}'
    radius: '{rounded.lg}'
  chip-active:
    background: '{colors.primary}'
    foreground: '#FFFFFF'
    radius: '{rounded.full}'
  chip-idle:
    background: '{colors.surface-soft}'
    foreground: '{colors.ink-muted}'
    radius: '{rounded.full}'
  filter-chips:
    active-background: '{colors.primary}'
    active-foreground: '#FFFFFF'
    idle-background: '{colors.surface-soft}'
    idle-foreground: '{colors.ink-muted}'
  composer:
    background: '{colors.surface}'
    border: '{colors.border}'
    focus-border: '{colors.focus}'
    radius: '{rounded.md}'
  cost-summary:
    background: '{colors.warning-soft}'
    foreground: '{colors.warning}'
    radius: '{rounded.md}'
  invitation-card:
    background: '{colors.surface}'
    border: '{colors.border}'
    accent: '{colors.support}'
    radius: '{rounded.lg}'
  conversation-row:
    background: '{colors.surface}'
    divider: '{colors.border}'
    radius: '{rounded.md}'
  message-composer:
    background: '{colors.surface}'
    border: '{colors.border}'
    radius: '{rounded.xl}'
  safety-menu:
    background: '{colors.surface}'
    danger: '{colors.danger}'
    radius: '{rounded.xl}'
  state-panel:
    background: '{colors.surface-soft}'
    foreground: '{colors.ink-muted}'
    radius: '{rounded.lg}'
  toast:
    background: '{colors.ink}'
    foreground: '#FFFFFF'
    radius: '{rounded.md}'
  message-mine:
    background: '{colors.primary}'
    foreground: '#FFFFFF'
    radius: '{rounded.lg}'
  message-other:
    background: '{colors.surface}'
    foreground: '{colors.ink}'
    radius: '{rounded.lg}'
  message-bubble:
    mine-background: '{colors.primary}'
    mine-foreground: '#FFFFFF'
    other-background: '{colors.surface}'
    other-foreground: '{colors.ink}'
    radius: '{rounded.lg}'
---

## Brand & Style

Quiet Hollow 像一间灯光柔和、门可以随时打开的小房间。它安静但不悲伤，关怀但不冒充医疗服务。界面把内容置于中心，用留白、稳定层级和明确反馈降低不确定感；不通过热榜、连续动画、红点轰炸或夸张庆祝制造停留压力。

现有紫色被保留为识别色，但饱和度与使用面积受控。暖灰画布减轻临床感，陶土色只表示“有人听见”的支持性时刻。系统图标优先，emoji 仅作为内容语气，不作为唯一功能图标。

## Colors

- `{colors.canvas}` 是全局画布；`{colors.surface}` 承载卡片、输入和底部栏。
- `{colors.primary}` 只用于主操作、当前导航和可交互焦点，不作为大面积装饰。
- `{colors.support}` 表示回应偏好、倾听邀请或支持性提示；不用于危险和错误。
- `{colors.support}` 只作装饰强调或浅色背景上的非文字标记；支持性正文使用 `{colors.support-text}`。
- `{colors.success}`、`{colors.warning}`、`{colors.danger}` 必须与文案/图标同时出现，颜色不是唯一状态信号。
- 任何正文不得使用 `{colors.ink-disabled}`；禁用色只用于不可操作控件。
- 正文/画布、muted/画布、主按钮/白字、support-text/浅底、成功/警告/危险文案及 focus ring 均按 WCAG 2.2 AA 验证：普通文本 ≥ 4.5:1，控件边界与焦点 ≥ 3:1。`{colors.border}` 不得单独承担可操作边界。

## Typography

使用系统字体，继承 iOS/Android/Web 的可读性与动态文字能力。`display` 只出现在欢迎页和重要空态；页面标题使用 `title`，卡片标题使用 `heading`，正文使用 `body`。禁止全大写中文、超细字重和正文截断关键安全文案。YAML 中 fontSize 的 px 是跨工具基准，lineHeight 是倍率；React Native theme adapter 去掉字号单位并按缩放后字号计算 numeric lineHeight，Web adapter 保留 CSS 单位/倍率。文本保持 `allowFontScaling`，组件以 minHeight + padding 允许 200% 字体扩高。

## Layout & Spacing

基础间距为 4px，常用节奏为 8 / 12 / 16 / 20 / 24 / 32 / 40。移动端左右边距 `{spacing.screen-gutter}`；Web 内容居中并限制 `{spacing.content-max}`。页面首屏只保留一个视觉主操作。列表卡片之间 12px，卡片内部 16px；安全提示与正文至少间隔 16px。

## Elevation & Depth

层级主要靠色调和间距，不靠阴影。普通卡片使用 1px `{colors.border}`；浮动投递按钮和底部确认层可使用低透明、宽扩散阴影。错误、举报或危机提示不通过更高阴影制造恐慌。

## Shapes

输入与按钮使用 `{rounded.md}`，内容卡与状态面板使用 `{rounded.lg}`，底部弹层使用顶部 `{rounded.xl}`。胶囊只用于筛选、状态与小型余额，不用于长段文本或整块卡片。

## Components

- **app-header** — 透明融入画布，标题与单一右侧动作保持 56px 最小高度。
- **button-primary** — 最小高度 52px，文字放大或换行时自动增高；单屏至多一个，pending 时保留宽度、显示进度并禁用。
- **button-secondary** — 次要动作或恢复动作；危险动作使用 danger 文案色与确认层，不复用主紫色。
- **hollow-card** — 正文、主题、回应偏好、时间与名额形成固定层级；整卡可点击时内部不嵌套第二主操作。
- **filter-chips** — 选中使用 `{components.chip-active}`；必须有选中语义和可访问状态。
- **composer** — 默认显示标签或明确占位；错误在字段下方，不只使用红框。
- **cost-summary** — 使用暖色浅底，逐行显示余额、成本与结果，不使用营销化促销样式。
- **invitation-card** — 以 support 色作细窄强调，明确显示首条回应、成本状态与邀请终态。
- **conversation-row** — 使用低对比分隔和稳定三行层级，不使用卡片阴影堆叠消息页。
- **message-composer** — 白色抬升表面，发送按钮沿用 primary；屏蔽状态时整体替换为只读说明。
- **safety-menu** — 单层白色底部面板；举报为普通动作，屏蔽为 danger 文案动作。
- **state-panel** — loading、empty、error 共用结构但文案和动作不同；error 必须提供恢复入口。
- **toast** — 深色中性底，只用于非阻断成功或轻微失败，最长两行。
- **message-bubble** — 自己与对方同时通过对齐、颜色和可访问标签区分；失败消息保留重试按钮。

## Do's and Don'ts

| Do | Don't |
|---|---|
| 用清晰文案说明扣币、等待与屏蔽后果 | 用模糊图标或颜色让用户猜 |
| 保留输入并提供重试 | 失败后清空草稿或重复扣费 |
| 有限批次内容与明确刷新 | 无限滚动、热榜和刺激性红点 |
| 用页面内反馈承载关键状态 | 连续 Alert 打断核心流程 |
| 系统图标 + 可访问标签 | emoji 作为唯一导航或安全入口 |
| 同一页面一个主操作 | 并列多个高饱和主按钮 |

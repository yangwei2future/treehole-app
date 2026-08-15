# Treehole App UX / 无障碍 / 安全体验第二轮终审

- 复审日期：2026-08-05（Asia/Shanghai）
- 范围：当前最新 Web / React Native 实现；重点复核上一轮 UX/安全 High 门禁
- 方法：只读代码审查、客户端与真实 PostgreSQL 测试、Web 构建、Chrome 320×740 实际旅程与 DOM/ARIA 检查
- 产品代码修改：无
- 结论：**GO（受控原型范围）**
- 残留门禁：**0 Critical / 0 High**
- 后续项：**6 Medium / 2 Low**

## 门禁结论

上一轮 6 个 High 均已关闭或降至非阻断后续项。举报在 320 px 下完整换行；消息级举报与 `sexual`/`minor` 原因码贯通前后端；Post Detail、Invitation、Chat 三个 surface 均具备独立举报/屏蔽入口和屏蔽二次确认；公开匿名 DTO 不再返回作者/参与者稳定 ID；Discover 主 CTA 有可感知动作；聊天会合并轮询页与历史页并在首次加载后滚到最新；三个 Tab 在浏览器辅助语义中均有中文标签。

在本轮 UX/安全范围内，没有发现仍应阻止受控原型继续开发或内部试用的 Critical/High，判定 **GO**。这不是面向公众生产发布的批准；Medium 中的原生键盘、焦点管理和目的受限标识仍应在外部测试前关闭。

## Critical / High

### Critical

无。

### High

无。

## 上一轮 High 关闭清单

| 原 High | 状态 | 复核证据 |
|---|---|---|
| H1：320 px 举报原因越界，modal 缺语义 | **关闭** | `ReportScreen` 使用可换行 `Row horizontal`；Chrome 320 px 实测 8 个原因全部位于 x=20..274，页面 `scrollWidth=320`；存在 `role=dialog`、`aria-label=举报`、`aria-modal=true`，无错误遮罩。 |
| H2：聊天举报对象/证据错误，原因码丢失 | **关闭** | 对方消息提供 `targetType: message` 入口（`src/screens/ChatScreen.js:67-73`）；conversation 举报改取最近 3 条消息，message 举报取目标消息（`server/src/services/index.js:238-246`）；`sexual`/`minor` 已进入 UI、服务校验和 migration 004。 |
| H3：屏蔽无确认，三个安全入口缺失 | **关闭** | PostDetail、Invitation、Chat 均有单层安全操作卡、独立举报/屏蔽与确认/取消（`PostDetailScreen.js:58-70`、`MessagesScreen.js:61-71`、`ChatScreen.js:52-64`）；浏览器实测 PostDetail 打开后同时出现举报/屏蔽，下一步出现确认、取消及永久只读警告；交互测试覆盖三个 target。 |
| H4：匿名内容 DTO 暴露稳定作者 ID | **关闭（公共面）** | post、invitation、conversation DTO 已移除 `author_id`、`inviter_id`、`post_author_id`、`other_user_id`（`server/src/services/index.js:9-11`）；block 改由服务端按 post/invitation/conversation target 解析；数据库集成测试断言 discover 不含 `author_id`。参与者可见 message `sender_id` 的进一步收敛列为 M4。 |
| H5：Discover“安静听一听”为空操作 | **关闭** | CTA 调用 refresh 并产生 live feedback（`DiscoverScreen.js:18-32`）；Jest 行为测试通过；真实浏览器点击后出现成功或失败反馈。随机发现由服务端新 seed 生成稳定批次。 |
| H6：聊天覆盖历史且首次停在旧消息 | **关闭核心缺陷** | `mergeMessages` 按 ID 去重、合并并按时间排序，轮询不再覆盖已加载历史（`useConversation.js:7-17,36-42`）；单元测试覆盖历史+最新页合并；Chat 首次加载完成后调用 `scrollToEnd`（`ChatScreen.js:37-44`）。深分页 cursor、后续新消息滚动和原生键盘列为 M2/M3。 |

## 本轮重点核验

### 320 px 举报与 dialog

- Chrome 视口：320×740；document scroll width：320。
- 8 个原因按钮全部存在、均在视口内，形成 5 行换行布局；无横向裁剪。
- Web DOM 检出命名 dialog 与 modal 语义；页面有有意义内容、无框架错误 overlay、无捕获到的 console error。
- 剩余焦点管理见 M1，不再构成安全入口不可达的 High。

### 安全入口与二次确认

- Post Detail：举报树洞、屏蔽用户、确认/取消均可达，浏览器通过。
- Invitation：举报邀请、屏蔽用户、确认/取消均实现，Jest 行为测试通过。
- Chat：标题栏“安全”为真实按钮；举报会话、消息级举报、屏蔽与确认/取消均实现，Jest 行为测试通过。
- 屏蔽动作使用 purpose-limited target，由服务端解析对方身份；客户端无需获取稳定用户 ID。

### 匿名 DTO

- 普通发现内容不再暴露作者 ID。
- Invitation 不再暴露邀请者/作者 ID；只返回当前用户所需 role。
- Conversation 不再暴露另一方 ID；屏蔽用 conversation target。
- Message 仍返回 participant-scoped `sender_id`，未形成公开内容跨帖关联，因此不保留 High；见 M4。

### Discover 与 Tab

- “安静听一听”执行刷新并通过 live region 给出结果，不再是死按钮。
- Chrome accessibility DOM 检出 `发现标签页`、`消息标签页`、`我的标签页` 三个 tab；当前 tab 的 `aria-selected` 正确。

## Medium（后续）

### M1 — Report 已有 dialog 语义，但初始焦点仍在 `body`

Chrome 实测进入 `/report/post/1` 后 `document.activeElement` 仍为 `BODY`。当前未实现标题/首项初始焦点、焦点圈定、Escape 关闭和关闭后的焦点恢复；Chip 在 radiogroup 中仍声明为 button 而非 radio（`src/components/Chip.js:8-12`）。建议在外部测试前补齐完整 Web modal keyboard pattern。

### M2 — 聊天历史合并已修，但轮询可能重置深分页 cursor

任何 load 都会用当前响应覆盖 `nextCursor`（`useConversation.js:36-41`）。用户加载旧页后，下一次 latest-page 轮询会把 cursor 重置到最新页边界，随后“加载更早”可能重复请求已合并的中间页，难以继续到更深历史。发送/收到初始滚动后的新消息也没有自动滚到底或“新消息”锚点。建议分别维护 oldest cursor 与 latest refresh，并测试 60+ 条消息、轮询交错和可视位置。

### M3 — 原生软键盘和 composer 可达性仍缺设备证据

Chat 仍把消息、composer 和安全区放在同一个 ScrollView；composer 不固定。`KeyboardAvoidingView` 只在 iOS 显式使用 `padding`，Android behavior 为 undefined（`src/components/Screen.js:52-58`）。本轮 Web 通过，但未执行 iOS/Android 软键盘、横屏和 200% 字号真机验证。受控内部原型不阻断，外部测试前需补证据。

### M4 — Message DTO 仍返回稳定 `sender_id`

消息接口是会话参与者授权范围，不再属于公开匿名内容泄露；但 UI 仅用该字段判断 mine，仍可改由服务端返回 `mine`，进一步减少跨会话关联面。Block list 的 user ID 同样应保持仅用于解除屏蔽、不得进入普通内容 DTO。

### M5 — 动态字号与输入框边界对比尚未调整

`allowFontScaling` 已开启，但 typography 使用固定数值 lineHeight（`src/theme/tokens.js:48-55`）；TextField 的 `#E5E1EA`/白色边界对比约 1.29:1（`src/components/TextField.js:31-46`）。建议在 200% 字号下验证并提高普通输入边界的非文本对比。

### M6 — 安全确认是内联卡片，缺少焦点转移与确认状态语义

二次确认本身已可用并关闭旧 High，但展开后没有将键盘/屏幕阅读器焦点移动到警告或“确认”按钮，也没有 group/dialog 命名。建议为三处共享同一可访问 Confirmation 组件，成功/失败后恢复到触发控件或明确结果 Notice。

## Low

### L1 — 原始枚举仍直接显示英文

topic、response preference、invitation status 仍可能显示 `emotion`、`listen`、`pending` 等内部值。建议集中本地化映射并覆盖未知 fallback。

### L2 — “已换一批”文案可能强于实际结果

服务端新 seed 通常会改变顺序，但内容极少时新批次可能与原批次相同。建议成功文案改为“已刷新这一批”，或比较 ID/顺序后再说“换一批”。

## 验证结果

| 检查 | 结果 |
|---|---|
| `npm test -- --watch=false` | PASS — 9 suites / 27 tests |
| `npm run test:all`（无 TEST_DATABASE_URL） | 预期 FAIL — 服务端明确拒绝静默跳过数据库门禁 |
| `TEST_DATABASE_URL=postgres://localhost:5432/treehole_test npm run test:server` | PASS — 18/18，0 skip |
| migration | PASS — through `004_report_reason_codes.sql` |
| `npm run build:web`（由 `start.sh` 执行） | PASS — Web bundle 约 1.4 MB |
| Chrome 320×740 | PASS — 有内容、无 overlay/console error；举报无横溢；dialog/tab/CTA/PostDetail safety 均符合上述结果 |

`vercel:agent-browser-verify` 指定的 `agent-browser` CLI 在当前环境仍不可用，因此按技能 fallback 使用 Chrome Headless/CDP 完成浏览器检查。临时浏览器与服务在报告完成后关闭。测试使用本地 demo/test 数据库；未执行 destructive reset。

## GO 的适用边界

本结论允许继续下一阶段开发与内部受控原型验证。若目标升级为外部受邀用户或公开发布，应至少关闭 M1、M3、M4、M5，并提供 iOS/Android 的软键盘、动态字号、屏幕阅读器与安全菜单焦点证据。

# PRD Addendum：研究依据与实现交接

## 竞品与模式证据

- [VentSpace](https://apps.apple.com/us/app/ventspace/id1514627232) 与 [Humans Anonymous](https://apps.apple.com/us/app/humans-anonymous/id1616020892) 采用主题/情绪组织内容，支持“先表达需要，再暴露最少身份”。
- [Sincerely](https://apps.apple.com/us/app/sincerely-vent-confess/id6443709181) 用写信、有限回响和虚拟拥抱弱化无限信息流与热度竞争。
- [Vent — Truly Heard](https://apps.apple.com/us/app/vent-truly-heard/id6757230709) 采用双向同意后开启私聊，为倾听邀请模型提供参考。
- [Reddit Post Guidance](https://support.reddithelp.com/hc/en-us/articles/17625458521748-Automations-Post-Comment-Guidance-Set-Up) 区分提示、举报和阻断，支持发布前柔性护栏。
- [7 Cups 危机处理说明](https://help.7cups.com/hc/en-us/articles/360026242233-Handling-Crisis-as-a-Listener) 明确同伴倾听不是危机服务，并将高风险情况转介专业资源。

## 平台约束

- Apple 对匿名/随机聊天按 UGC 规则审查；必须具备过滤、举报、屏蔽、响应机制与公开支持联系方式：[App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)。
- Google Play 要求 UGC 条款确认、应用内举报和屏蔽，并禁止变现机制鼓励不良内容：[UGC Policy](https://support.google.com/googleplay/android-developer/answer/9876937)。
- “匿名”只表示对其他用户隐藏直接身份；平台仍需以最小化原则处理手机号、JWT 和聊天内容。

## Expo 57 实现约束

- 以 Expo 57 官方矩阵为准：React Native 0.86、React 19.2.3、React Native Web 0.21；本地验证基线使用 Node 22 LTS，而不是当前机器的 Node 25。
- API 地址使用静态点号访问的 `process.env.EXPO_PUBLIC_API_URL`；该前缀内容会进入客户端包，不得放置密钥。
- 根节点使用 `SafeAreaProvider`；自定义头部和底部输入栏通过 `useSafeAreaInsets` 处理，避免固定状态栏高度。
- 聚焦刷新使用 `useFocusEffect` 与 cleanup/过期响应保护；Web 配置 linking 并验证 URL 刷新与浏览器返回。

## 实现交接

- 投递增加主题、回应偏好与发布前安全提示。
- 捞取改为原子创建倾听邀请，投递者接受后再创建会话。
- 发现页不做公开热榜和无限滚动；采用有限批次与明确刷新。
- 举报和屏蔽并行：屏蔽即时生效，举报进入审核状态；安全设置可管理屏蔽名单。
- 危机表达不羞辱或清空草稿，显示地区化求助资源；MVP 不宣称 AI 自动保障安全。

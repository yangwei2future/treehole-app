---
project_name: 'treehole-app'
user_name: 'yangwei'
date: '2026-08-04'
sections_completed: ['technology_stack', 'language_rules', 'framework_rules', 'testing_rules', 'quality_rules', 'workflow_rules', 'anti_patterns']
existing_patterns_found: 8
status: 'complete'
rule_count: 58
optimized_for_llm: true
---

# Project Context for AI Agents

_此文件包含 AI 代理在本项目中实现代码时必须遵循的关键规则与模式，重点记录容易被忽略的细节。_

---

## Technology Stack & Versions

- Expo `57.0.9`、React `19.2.3`、React Native `0.86.2`、React Native Web `0.21.2`。
- React Navigation：Native `7.3.14`、Native Stack `7.18.6`、Bottom Tabs `7.18.14`；AsyncStorage `2.2.0`。
- 前端使用 JavaScript ES Modules；后端使用 Node.js CommonJS、Express、PostgreSQL。
- 精确 npm 依赖版本以根目录 `package-lock.json` 为准；使用 npm，不得擅自更换包管理器。
- PostgreSQL 16 是 `start.sh` 指定的本地开发基准。
- 根目录锁定 Express `5.2.1`，但 `server/package.json` 声明 Express `^4` 且没有独立 lockfile；修改后端前必须统一依赖边界和实际运行版本。
- Expo 57 官方矩阵使用 Node.js `22.13.x`；本项目以 Node 22 LTS 为验证基线，并应补充 `engines`/`.nvmrc`，不得把开发机器的 Node 25 当作项目约束。
- 支持 iOS、Android 与 Web；交互改动必须验证平台差异。

## Critical Implementation Rules

### Language-Specific Rules

- 客户端保持 JavaScript ES Modules；服务端保持 CommonJS。在依赖边界统一前，不得在同一运行环境混用两种模块制式。
- 页面组件使用 `PascalCase` 和默认导出；变量、hooks 与函数使用 `camelCase`；共享常量使用 `UPPER_SNAKE_CASE`。
- 数据库/API 的 `snake_case` 字段只保留在接口边界；组件内部新增字段优先使用 `camelCase`，不得破坏现有 API 契约。
- 当前没有 TypeScript、PropTypes 或静态类型保护；来自 API、路由参数、AsyncStorage 和环境变量的数据必须进行运行时校验。
- 异步代码使用 `async/await`，并通过 `try/catch/finally` 完整维护 loading 和错误状态；禁止空 `catch {}` 与静默失败。
- API 层必须统一处理网络异常、非 2xx 状态、非 JSON 响应、401 和异常响应结构，不能只判断业务字段 `code === 0`。
- 用户触发的异步操作必须防止重复提交；组件卸载、筛选切换或请求过期后不得继续更新页面状态。
- 状态文案、金币规则和业务枚举统一放入 `src/constants/`，禁止在多个页面散落魔法数字与重复字符串。
- 不得在日志或用户可见错误中泄露 JWT、手机号、聊天正文、SQL 或服务端内部信息。

### Framework-Specific Rules

- 保持根级 Native Stack + `Main` 内 Bottom Tabs 的导航结构；变更路由时同时检查 `navigate`、`replace`、`goBack` 与返回栈行为。
- 导航参数只传稳定 ID 和必要展示信息；目标页验证参数并按 ID 获取最新数据，不依赖可能过期的完整对象。
- 身份认证使用单一会话来源：安全持久化 token、启动恢复、退出清除；页面不得自行猜测登录状态或硬编码当前用户 ID。
- 聚焦刷新、下拉刷新、发送后刷新和轮询必须采用单一明确策略，避免重复或重叠请求；订阅、监听器和定时器必须清理。
- 每个页面显式提供 loading、empty、error、success/feedback 状态，禁止空白页、永久加载或静默失败。
- API base URL 使用 Expo 环境配置，并分别支持 Web、iOS 模拟器、Android 模拟器和真机。
- 提取共享设计 token 与基础组件，统一颜色、间距、圆角、字体、按钮、输入框、卡片和状态反馈。
- 交互控件必须具备 disabled、pressed、pending 和无障碍状态；验证触控区域、键盘、安全区、焦点和返回键行为。
- 聊天消息归属从认证用户 ID 判断，不得继续使用 `sender_id === 999`；轮询仅在页面聚焦时运行且不得重叠。
- 列表增长后按证据引入分页、稳定回调或 memoization，不做无依据的过早优化。

### Testing Rules

- 当前没有前端测试框架或测试文件；根目录没有 `test` 脚本。不得声称未实际运行的测试或覆盖率。
- 引入测试工具前必须依据 Expo 57 文档确认兼容版本；前端测试用户可见行为，不锁定内部 state、样式对象或实现细节。
- 每项交互至少覆盖初始/加载、空数据、成功、失败、401、表单校验、禁用与防重复提交、刷新/重试及导航参数缺失。
- 聊天额外覆盖轮询清理、请求重叠、消息发送失败和页面卸载；测试不得依赖真实网络、真实五秒等待或固定用户 ID。
- 将 base URL、fetch、token storage、timer 等副作用置于可替换边界，便于组件和服务测试。
- 服务端分离 app 创建与端口监听，并允许注入数据库；事务测试覆盖成功、余额不足、名额耗尽、重复请求和回滚。
- 自动化测试能力补齐前，至少记录并执行 iOS、Android、Web 的手工冒烟步骤，明确实际命令、平台与结果。

### Code Quality & Style Rules

- 延续现有命名与模块规范；不在同一功能改动中顺带进行全仓格式化或模块制式迁移。
- 屏幕负责 UI 组合与导航；数据访问和副作用下沉至 service/hook。服务端新增功能按路由、业务服务和数据访问边界拆分，不继续扩张单文件。
- 新页面优先复用设计 token 和基础组件，禁止复制新的魔法色值、尺寸、状态文案或业务费用。
- 所有异步路径必须显式处理 pending、error 和恢复；移除未使用 import、空 catch、硬编码身份与不可恢复提示。
- 在正式引入 ESLint/Prettier 前保持现有单引号、分号和可读格式；引入后通过 npm scripts 固化本地与 CI 的同一命令。
- 颜色不得作为唯一状态提示；图标与 emoji 控件提供可访问标签，移动端控件保持足够触控区域。
- 注释解释不明显的业务约束与取舍，不复述代码；接口、环境变量和启动变化同步更新文档。

### Development Workflow Rules

- 修改 Expo/React Native 代码前查阅 Expo 57 精确版本文档及根 lockfile 中的真实版本。
- 使用 npm；依赖变更同步提交根 `package-lock.json`。服务端依赖边界统一前，不得在根目录和 `server/` 随意分别安装。
- 修改前后检查 `git status --short`、`git diff` 和 `git diff --check`；保留用户现有改动与 BMAD 产物，不清理、重置或顺带提交。
- 提交保持小而聚焦，沿用 `feat:`、`fix:`、`test:`、`docs:` 等意图前缀；不得提交 `.env`、密钥、构建产物或无关文件。
- 数据库结构变化必须提供可重复执行、可审查、可回滚的 migration，不依赖本机手工建表。
- 每项交互改动验证加载、空态、成功、失败、重复点击及返回/重进；跨平台改动验证 iOS、Android 与 Web。
- 启动文档分别说明 Expo 客户端、API、数据库和 Web 构建流程；当前 `start.sh` 不是跨平台标准流程，且不会生成服务端所需 `dist/`。

### Critical Don't-Miss Rules

- 生产环境禁止默认 JWT 密钥；缺少密钥时启动失败。JWT 设置有效期，并设计持久化、登出和 401 回登录流程。
- 未接入真实短信验证前，测试验证码登录必须由环境开关隔离并明确标识，不能进入生产认证路径。
- 所有资源接口同时执行认证和对象级授权；读写消息前验证会话成员，创建会话前验证有效捞取关系。
- 外部输入在服务端校验、归一化并限制长度/范围；错误返回稳定代码，不泄露 SQL、表名、堆栈或敏感内容。
- CORS 使用允许来源列表；登录、发帖、发消息、捞取和举报增加限流与滥用保护。
- 金币、容量、捞取、会话和首条消息等关联写入必须处于同一事务，并以唯一约束实现幂等；禁止扣币成功但会话失败。
- 禁止捞取自己的帖子、重复捞取和绕过名额；达到上限时同步更新帖子状态。数据库 schema 与索引必须纳入 migration。
- 所有写操作设置 pending、防重复点击与失败恢复；读请求取消或忽略过期响应，避免筛选切换和卸载后的竞态。
- 聊天使用增量分页或游标同步，避免每五秒获取完整历史；帖子和消息分页参数转换为整数并设置上限。
- 举报、屏蔽和内容下架状态必须在读取路径生效；日志、错误与分析事件不得包含手机号、JWT 或私聊正文。

---

## Usage Guidelines

**For AI Agents:**

- 实现任何代码前完整阅读本文件，并遵循全部规则。
- 存疑时采用限制更严格、风险更低且与现有模式一致的方案。
- 出现新的稳定模式或技术栈变化时同步更新本文件。

**For Humans:**

- 保持内容精炼，只记录代理容易忽略的项目特定规则。
- 技术栈、架构或工作流变化时更新；定期删除失效或已成为工具强制项的规则。

Last Updated: 2026-08-04

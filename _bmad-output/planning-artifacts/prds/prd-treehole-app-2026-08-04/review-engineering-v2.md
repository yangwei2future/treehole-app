# Engineering Re-review v2 — treehole-app 页面交互重设计

- **复核对象：** `prd.md`、`addendum.md`、`review-engineering.md`
- **日期：** 2026-08-04
- **结论：** **CONDITIONAL GO。无 Critical，可进入架构、epics/stories 与 Phase 0 工程基线实现；Phase 1 的邀请/金币事务编码前必须由架构产物锁定下述两个 High。**

## 1. 上一轮门禁关闭情况

| v1 finding | v2 状态 | 复核结论 |
|---|---|---|
| F1 邀请状态机未闭合 | 大部分关闭 | PRD 已固定 6 个状态、24 小时过期、接受建唯一会话、拒绝/过期/撤回/屏蔽退款与释放名额、幂等/唯一约束。仍有 accepted 后屏蔽的转换语义需架构锁定。 |
| F2 金币/名额规则不足 | 已关闭 | 已固定基础 1 名额免费、最多 3 名额、每增 1 名额发布时扣 5 金币；邀请创建扣 1 金币及退款条件明确。 |
| F3 schema/migration 缺失 | PRD 门禁关闭，代码待实现 | PRD 已将可重复 schema/migration、seed、核心事务测试列为 MVP 和首阶段交付，并明确旧数据安全默认值；具体 DDL/回填属于架构与 Phase 0 实现。 |
| F4 授权/block 语义不足 | 大部分关闭 | block 已固定为终止待处理邀请、阻止新消息、互相隐藏、历史只读、可解除；对象授权仍需架构输出资源动作矩阵。 |
| F5 MVP 过大 | 已关闭到可执行程度 | 已明确受控原型而非商店发布，并拆成工程基线、核心纵向旅程、体验完善三个可运行增量。 |
| F6 验收不可测试 | 部分关闭 | 关键金币/邀请/屏蔽结果已可断言，新增“信任与可预测性”指标；限流、性能、可访问性与用研样本协议仍需在测试计划量化，但不阻塞 Phase 0。 |

## 2. Remaining High

### [High] H1 — accepted 邀请在后续屏蔽时的状态与容量不变量仍有歧义

PRD FR-12 写明邀请可处于 `accepted` 或 `blocked`，并称“任一方屏蔽时原子退还 1 金币并释放名额”；FR-16 又要求历史会话保留只读。由此产生尚未明确的业务结果：

- 已接受并已产生会话的邀请，屏蔽后是否从 `accepted` 转成 `blocked`；若是，会丢失“曾接受”的单值状态信息。
- 已经完成连接后仍退款并释放帖子名额，可能使该帖子累计建立的会话数超过 `max_fishers`；需明确 `max_fishers` 限制当前活跃连接还是历史接受总数。
- 解除屏蔽时只恢复可见性、恢复发消息，还是需要重新邀请/扣币；PRD 仅写“可解除”。

**进入 Phase 1 前的关闭条件：** 架构状态表区分 invitation lifecycle 与 relationship/block state，或明确允许的复合状态；定义 accepted 后 block/unblock 的退款、容量和消息行为，并以数据库不变量及事务测试固定。

### [High] H2 — 对象级授权要求仍不是可实施的资源动作契约

FR-20 只有“帖子、会话、消息、举报和金币操作同时执行认证与对象级授权”以及“返回稳定 403/业务码，不泄露资源是否存在”。这不足以直接修复当前任意登录用户可按 conversation ID 读写消息的问题，也存在“403 是否泄露对象存在”的契约张力。

**进入 Phase 1 前的关闭条件：** 架构产出最小授权矩阵，至少覆盖作者 A、邀请者 B、旁观者 C 对 post/invitation/conversation/message/report/block/coin-ledger 的 list/read/create/accept/reject/send/exit 权限；固定 unauthorized/not-found 的统一响应策略；三用户负向 API 测试列入对应 stories 的验收条件。

## 3. Remaining Medium（不阻塞开始）

- **验收阈值仍需测试计划量化：** “正常网络”“明显卡顿”“足够触控区域”“适当限流”仍不是确定断言；建议采用本地反馈 ≤100 ms、44×44 pt、端点级限流表和 API p95 条件。
- **SM-1/SM-4 缺少样本协议：** 90%/80% 没有样本量、招募条件和任务失败定义；可作为后续可用性验证计划，不应伪装成当前自动化门禁。
- **筛选与内容护栏枚举未固定：** “同属性”仍未指定 MVP 是 gender 或其他字段；高风险/联系方式规则未定义。架构/API 可先使用服务端公开配置与保守规则集，避免客户端写死。
- **Phase 0 清单宜显式加入依赖边界：** 当前根依赖未安装，`server/package.json` 无 lockfile 且 Express/bcryptjs 与根版本不一致。epic/story 必须包含 Node 22 声明、npm 安装边界和干净环境启动验证。
- **Web 承诺需分层：** PRD 同时说每阶段 Web 可构建与 MVP Web 核心流程完整；story 验收应区分“可构建”与“UJ-1 至 UJ-4 冒烟通过”。

## 4. 可进入实现的边界

### 立即可做

- UX 与架构产物。
- Phase 0：Node/npm 依赖边界、服务端 app/listen 分离、环境化 API、session 恢复/401/退出、baseline migration + seed、统一错误、测试数据库与最小 API 测试、设计 token。
- 对现有越权消息接口的防护可作为 Phase 0 安全修复提前完成。

### 需 H1/H2 关闭后做

- invitation/fish/conversation 新事务与 migration。
- accepted 后 block/unblock、退款、容量回收。
- invitation/conversation/message 的完整读写 API 与并发测试。

### 最终 gate

本 PRD 已从“目标正确但不可直接实现”提升为“可按阶段启动”。建议 implementation-readiness verdict 设为：

> **GO for Phase 0; GO for Phase 1 only after architecture records H1/H2 decisions and stories carry their invariant/authorization tests.**

Critical：**0**  
High：**2**  
Medium：**5**

# Reconciliation：现有仓库

## 已覆盖

- 7 个现有页面、根 Stack + 三 Tab、API 服务、金币、树洞、捞取和会话均在 PRD 中有目标映射。
- token 内存态、年龄确认未恢复、固定 localhost、空 catch、硬编码用户 ID、轮询重叠、缺少错误态等已转化为 FR/NFR。
- 缺少 schema/migration、Express 依赖边界与不可复现数据库已纳入 Brownfield 迁移和实现准备门禁。

## 无遗漏的关键定性输入

- 现有产品的“温和、匿名、低刺激”视觉方向保留，但信息层级、状态反馈与安全出口需要系统化重构。

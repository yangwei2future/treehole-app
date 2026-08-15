# Reconciliation — Brownfield Codebase

- 保留 Expo、React Native、React Navigation、AsyncStorage、Express、PostgreSQL 与 JavaScript 模块边界。
- 将现有 screen 直调 API 演进为 screen → hook → service，不要求一次性迁移到新语言或新状态库。
- 将单文件 Express 拆为 app/routes/services/repositories，并统一到根锁文件已有 Express 5.2.1。
- 新 migration/seed/reset 解决仓库无 schema 的可复现性缺口；旧数据迁移策略在首个数据库 story 中落实。

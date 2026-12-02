# Clockin Scheduler (`clockin-scheduler`)

月度打卡与请假工时统计 PWA 应用（基于 Quasar + Vue 3 + TypeScript）。

## 功能

- 按月日历记录每日上班 / 下班打卡时间（本地 `localStorage` 持久化）
- 记录每日请假天数（`0` / `0.5` / `1` 天）与备注，并在日历标记展示
- 自动统计当月请假天数、累计工时（请假按 8 小时/天折算），并按月度目标（240 小时）计算剩余工作日每日所需打卡时长

## 开发与构建

```bash
# 安装依赖
npm ci

# 启动开发服务器
npm run dev

# 代码检查 / 类型检查 / 单元测试
npm run lint
npm run typecheck
npm test

# 代码格式化
npm run format

# 构建 PWA 生产产物
npm run build
```

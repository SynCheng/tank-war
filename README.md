# Tank War · 策略自走棋坦克大战

一款网页即开即玩的多人 **「NBA 2K 构筑 + 坦克自走棋」** 实时策略对战游戏。

玩家无需手动控制坦克走位或射击，而是化身幕后指挥官：在整备期秘密分配 **10 维属性点数**、解锁 **30 种铜/银/名人堂徽章**、调教 **5 维坦克大脑策略**；进入战斗后，所有坦克将在经典《坦克动荡》风格的 2D 迷宫中全自动实时演算——自主寻路、计算墙体反弹弹道、争夺打卡点与洗点宝箱、躲避缩毒并互相淘汰。

---

## 核心特性

- **10 维属性 + 30 枚质变徽章**：涵盖火力、弹道、射速、机动、装甲、战术、火控、电磁、工程、续航十大维度，每项属性在 `3 / 6 / 9` 级分别解锁铜 / 银 / 名人堂（HoF）质变徽章（如破甲重弹、拆墙巨炮、几何大师、磁吸折射、扇形弹幕、幽灵瞬步、哨戒炮塔、过载电磁等）。
- **5 维「坦克大脑」策略面板**：独立配置主目标倾向（抢点 / 猎杀 / 寻宝 / 均衡）、交战姿态（突进 / 拉扯 / 折射盲射 / 潜行）、索敌优先级、残血反应与团队协同。
- **双模式与 AI 凑桌**：支持 **2~8 人**自由混战（FFA）或 **2~4 支队伍**组队对抗（Team），内置 **10 种预设流派 AI 人机** 与 4 档难度（新秀 / 职业 / 全明星 / 名人堂），单人也可随时开局测试构筑。
- **自走棋式总血量淘汰 + 暗牌博弈**：每名指挥官初始 `100` 点总血量，整备期全员加点与策略严格保密；通过实战观察对手流派，利用利息机制（每存 `10` 点每回合额外 `+1` 利息）与「洗点券」在关键回合突然转型反制。
- **20 张预制连通迷宫与局内动态事件**：每张迷宫均由确定性种子生成并通过 100% 连通性与适度环路校验；对局中定时刷新普通/黄金打卡点、洗点宝箱与后期缩毒圈。
- **双后端运行架构**：既支持本地 **Node.js + Express + WebSocket** 自托管 / 局域网开黑，也支持部署至 **Cloudflare Workers + Durable Objects（SQLite）** 全球边缘联机。

---

## 技术栈

| 模块 | 技术选型 |
| :--- | :--- |
| 前端 (`client`) | React 19, TypeScript, Vite 6, HTML5 Canvas, Web Audio API |
| 共享引擎协议 (`shared`) | TypeScript（10 维数值模型、30 徽章定义、20 张迷宫生成器、WS 协议） |
| Node 服务端 (`server`) | Node.js, Express 4, `ws`, 确定性实时物理与 AI 演算引擎 |
| 边缘服务端 (`worker`) | Cloudflare Workers, Durable Objects (`TankRoomDO`), Vite |

---

## 快速开始

### 环境要求

- **Node.js** `>= 20`（推荐 LTS）
- **npm** `>= 10`

### 1. 安装依赖

```bash
npm install
```

### 2. 开发模式运行

同时启动后端服务（默认端口 `3001`）与前端 Vite 开发服务器（默认端口 `5173`，自动代理 `/api` 与 `/ws`）：

```bash
npm run dev
```

启动后访问：`http://localhost:5173`

### 3. 生产构建与本地启动

```bash
npm run build
npm run start
```

生产模式下由 Node 服务端统一托管静态前端与 WebSocket，默认访问：`http://localhost:3001`（可通过环境变量 `PORT` 自定义端口）。

### Windows 一键启动脚本

仓库根目录提供了面向 Windows 的批处理脚本（基于 `scripts/launch.ps1`）：

- `启动坦克大战.bat` — 自动检查依赖/构建并启动本地服务，输出本机与局域网联机地址
- `重新构建并启动.bat` — 强制重新编译后重启服务
- `停止坦克大战.bat` — 停止占用的本地服务进程

---

## 测试与平衡性基准

```bash
# 运行房间管理回归测试、战斗模拟单元测试与多迷宫无头对抗测试
npm run test:sim

# 运行流派平衡性基准测试
npm run bench:sim

# 检查 Cloudflare Worker 类型
npm run typecheck -w worker
```

---

## 部署至 Cloudflare Workers（可选）

项目内置了完整的 Cloudflare Workers + Durable Objects 配置（[worker/cloudflare.config.ts](worker/cloudflare.config.ts)）。

> 部署前请根据你自己的域名情况修改 `worker/cloudflare.config.ts` 中的 `domains` 字段（或移除自定义域名仅使用 `workers.dev`）。

```bash
# 本地启动 Cloudflare Worker 开发环境
npm run dev:cf

# 构建 Worker 与前端资源
npm run build:cf

# 登录 Cloudflare 后执行部署
npx cf login
npm run deploy:cf
```

---

## 目录结构

```text
Tank War/
├── client/          # React + Canvas 前端界面、十维雷达图、徽章预览与音效
├── server/          # Node.js Express + WebSocket 服务、房间管理与物理/AI 演算引擎
├── shared/          # 前后端共享类型、10 维数值配置、20 张迷宫生成与通信协议
├── worker/          # Cloudflare Workers + Durable Objects 边缘房间实现
├── scripts/         # Windows 启动脚本与 Cloudflare 部署脚本
├── GAME_DESIGN.md   # 游戏设计文档（GDD）
├── package.json     # npm workspaces 根配置
└── LICENSE          # MIT 开源协议
```

---

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。

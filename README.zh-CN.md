<div align="center">

<img src="client/public/favicon.png" width="108" alt="Tank War Logo" />

# Tank War · 策略自走棋坦克大战

**「NBA 2K 构筑 × 坦克动荡迷宫自走棋」网页实时策略对战游戏**

*自由分配 10 维属性点数、解锁 30 枚质变徽章、调教 5 维坦克大脑策略，在 2D 跳弹迷宫中实时自动演算对决。*

<p>
  <a href="https://tankwar.bond">
    <img src="https://img.shields.io/badge/在线试玩-tankwar.bond-FF5A1F?style=flat-square&logo=cloudflare&logoColor=white" alt="在线试玩" />
  </a>
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/Cloudflare_Workers-Durable_Objects-F38020?style=flat-square&logo=cloudflareworkers&logoColor=white" alt="Cloudflare Workers" />
  <a href="https://github.com/SynCheng/tank-war/releases">
    <img src="https://img.shields.io/github/v/release/SynCheng/tank-war?style=flat-square&color=18181B" alt="最新版本" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-18181B?style=flat-square" alt="MIT 开源协议" />
  </a>
</p>

<p>
  <a href="README.md">English</a> | <strong>简体中文</strong>
</p>

<p>
  <a href="https://tankwar.bond">🎮 立即在线开玩</a> •
  <a href="#-实机界面演示">📸 实机截图</a> •
  <a href="#-核心玩法机制">🧠 核心机制</a> •
  <a href="#%EF%B8%8F-技术架构">🏗️ 技术架构</a> •
  <a href="#-快速开始">🚀 快速开始</a> •
  <a href="#%EF%B8%8F-部署至-cloudflare-workers">☁️ 边缘部署</a>
</p>

</div>

---

**Tank War** 是一款网页打开即玩的多人实时策略自走棋游戏。

玩家无需手动操作走位或瞄准，而是化身**幕后战术指挥官**：在保密的整备期分配 **10 维属性点数**、解锁 **30 种铜/银/名人堂（HoF）质变徽章**、权衡**余点利息与洗点券**，并配置 **5 维坦克大脑策略**。进入战斗后，权威服务端以 30Hz 驱动物理碰撞、A\* 迷宫寻路、墙体多次折射弹道、打卡点争夺、洗点宝箱与后期缩毒，呈现高密度的自动跳弹对抗。

---

## 📸 实机界面演示

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/home.png" alt="Tank War 主界面" />
      <br />
      <sub><strong>战术蓝图主界面</strong> — 背景实时 AI 跳弹演练，支持单人极速开局与创建好友房间</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/lobby.png" alt="多人联机大厅" />
      <br />
      <sub><strong>联机大厅与房间配置</strong> — 一键分享邀请链接，自由混战 / 组队对抗与 4 档 AI 难度</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/prep.png" alt="十维整备构筑界面" />
      <br />
      <sub><strong>十维秘密整备台</strong> — 10 维雷达图、30 枚铜/银/紫徽章矩阵、利息经济与 5 维坦克大脑</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/battle.png" alt="实时迷宫战斗画面" />
      <br />
      <sub><strong>实时 2D 迷宫演算</strong> — 打卡点、洗点宝箱、可破坏墙体、炮台装置与实时战况播报</sub>
    </td>
  </tr>
</table>

---

## ✨ 核心特性

- **10 维属性 + 30 枚质变徽章**：涵盖**火力、弹道、射速、机动、装甲、战术、火控、电磁、工程、续航**十大维度。每项属性在 `3 / 6 / 9` 级分别解锁**铜 / 银 / 名人堂（HoF）**质变徽章，带来破墙巨炮、磁吸折射、扇形弹幕、光学迷彩、迷你哨戒炮、过载电磁等流派核心机制。
- **5 维「坦克大脑」策略面板**：独立配置**首要目标、交战姿态、选敌逻辑、残血反应与团队协同**，直接驱动底层 Utility AI 与 A\* 寻路决策。
- **自走棋式总血量淘汰 + 暗牌博弈**：每名指挥官初始 `100` 点总血量与 `12` 点开局点数；支持**每存 `6` 点每回合 `+1` 利息（上限 `+3`）**、阶梯加点成本（`1~3` 级每级 `1` 点、`4~6` 级 `2` 点、`7~10` 级 `3` 点）、**单局最多 `2` 条名人堂（`9` 级）路线**、连胜/连败经济与 MVP/SVP 奖励。整备期加点严格保密，利用「洗点券」可进入本地草稿模式原子化转型反制。
- **2~8 人混战 / 组队 + 10 种流派 AI**：支持自由混战（FFA）或 2~4 支队伍对抗（共享总血量、点数同步到账、关闭友伤），内置 **10 种预设流派 AI 人机**与 **4 档难度**（新秀 / 职业 / 全明星 / 名人堂），单人也可随时开局。
- **20 张预制连通迷宫与动态事件**：确定性种子生成并通过 100% 连通性与 `17%~25%` 环路率校验；对局内定时刷新普通（`+1`）/ 黄金（`+2`）打卡点、洗点宝箱与后期缩毒圈。
- **双后端运行架构**：既支持本地 **Node.js + Express + WebSocket** 自托管 / 局域网开黑，也支持部署至 **Cloudflare Workers + Durable Objects（SQLite）** 全球边缘联机。

---

## v2.1 上手与复盘

- 在「单人开局」选人数，第一轮可预览并应用 12 点快捷起手。应用保留当前策略，支持撤一步。「我的构筑」在本机每份档案可保存 12 套属性和策略。
- 坦克自动移动和开火。每轮有一次指挥令，允许手动时按 Q 或点击按钮。车毁后可查看最后 5 秒的伤害、观察击毁者、预调下轮策略。指挥官仍有血量时，下轮继续参战。
- 「自由训练」可选地图、流派、双方预算并慢放重试。「每日挑战」按北京时间零点换题，累计 1、3、7 天首胜解锁本机首页头像框。二者均不计入正式战绩。
- 好友房默认自由累计。两人混战或两队对抗可开启三局两胜、五局三胜。决出冠军后下一局重新计分，固定阵容变更也会重新计分。

## 🧠 核心玩法机制

### 单局与回合流程

```mermaid
flowchart LR
    A["房间大厅<br/>2~8 人或 AI 凑桌<br/>自由混战 / 组队对抗"] --> B["秘密整备期 (25s)<br/>10 维加点 · 30 枚徽章<br/>5 维大脑 · 留息与洗点"]
    B --> C["30Hz 权威演算期<br/>A* 寻路 · 折射弹道预判<br/>打卡点 · 宝箱 · 毒圈收缩"]
    C --> D["回合结算<br/>顺位扣血 · 保底 +2 点<br/>人头/打卡/MVP/利息结算"]
    D -->|"存活人数 > 1"| B
    D -->|"仅剩最后 1 名/队"| E["决出总冠军<br/>全员 Build 亮牌"]
```

### 10 维属性与 30 枚徽章总览

每项属性上限 `10` 点，分别在 **`3` 级（铜）**、**`6` 级（银）**、**`9` 级（名人堂紫）** 解锁质变徽章：

<details>
<summary><strong>点击展开完整 10 维属性与 30 枚徽章列表</strong></summary>

| 属性 | 每级成长 | 3 级【铜徽章】 | 6 级【银徽章】 | 9 级【名人堂紫徽章】 |
| :--- | :--- | :--- | :--- | :--- |
| **火力** | 炮弹伤害 `+3` (`22 → 52`) | **破甲重弹**：附加目标 `5%` 最大生命穿透伤害 | **高爆溅射**：命中或耗尽引爆造成小范围溅射 | **拆墙巨炮**：每第 3 发变为破墙弹直接炸毁内墙 |
| **弹道** | 弹速 `+8%`，每 2 级反弹 `+1` (`2 → 7`) | **几何大师**：AI 解锁 2~3 次折射弹道预判盲射 | **越弹越痛**：每次反弹伤害 `+25%`（最多 3 层） | **磁吸折射**：反弹后擦过敌人自动轻微追踪拐弯 |
| **射速** | 装填 `-6%` (`1.85s` 基准)，每 3 级弹匣 `+1` (`3 → 6`) | **双联点射**：每 3 次射击触发 1 次快速 2 连发 | **扇形弹幕**：齐射 3 发小角度散弹（46% 伤害） | **狂热收割**：击杀回满弹匣，下次开火启动 `4s` 射速翻倍 |
| **机动** | 移速 `+6%` (`120 px/s` 基准)，转向 `+8%` | **灵巧规避**：AI 强化侦测高速来袭弹并提前侧移 | **战术冲刺**：`6s` 冷却自动短距冲刺躲弹/抢箱 | **残影滑步**：全速体积 `-20%`，每 `5s` 免疫 1 次直击 |
| **装甲** | 最大血量 `+15 HP` (`100 → 250`) | **防爆内衬**：自身反弹弹与溅射误伤降低 `70%` | **自修护盾**：脱战 `4s` 后每秒回复 `6 HP` | **不屈壁垒**：每局 1 次非毒致命伤锁 `1 HP` 无敌 `1.25s` 并清弹 |
| **战术** | 打卡速度 `+8%` (`2.40s` 基准)，视野 `+8%` (`260px`) | **极速骇入**：打卡速度 `+25%`，离圈 `2s` 不归零 | **光学迷彩**：静止或打卡时半隐身，侦测距离约 `-55%` | **先知赏金**：提前 `3s` 预知刷新点，打卡额外 `+1` 点 |
| **火控** | 暴击率 `+3%` (`0 → 30%`)，误差 `-7%` | **行进稳射**：移动急转开火无散射惩罚，后摇 `-18%` | **弱点暴击**：暴伤升至 `1.6x`，打高血/打卡目标暴击翻倍 | **穿透狙击弹**：每第 4 发变为高速穿透光束，穿透 1 敌并穿盾 |
| **电磁** | 命中减速 `+2.5%` (`1.2s`)，控场抗性 `+5%` | **震荡干扰**：命中倒退敌人打卡 `25%` 并短暂拖慢装填 | **电磁力场**：`86px` 干扰圈使近身敌坦移速转向 `-20%` | **过载脉冲**：每 `8s` 释放 EMP 令周围敌人哑火 `0.8s` 并清弹 |
| **工程** | 装置冷却 `-6%`，强度 `+10%`，复合减伤 `+0.8%`（上限 `8%`） | **感应地雷**：每 `9s` 沿途埋设 1 颗地雷（上限 2 颗） | **旋转能量盾**：每 `8s` 生成全向能量盾格挡 1 发敌弹 | **迷你哨戒炮**：路口部署 1 座自动迷你炮台协助封路补刀 |
| **续航** | 伤害吸血 `+3%` (`0 → 30%`)，抗毒 `+3%` | **嗜血回收**：每次击杀敌方坦克立刻回复 `20%` 最大生命 | **过量虹吸**：满血溢出吸血转化为最多 `35 HP` 临时护盾 | **浴血狂涌**：血量低于 `40%` 吸血翻倍，命中加快装填 |

</details>

### 5 维「坦克大脑」策略

| 策略维度 | 可选倾向 | 决策影响 |
| :--- | :--- | :--- |
| **首要目标** | `抢点` · `猎杀` · `寻宝` · `均衡` | 决定 AI 宏观 A\* 导航目的地的效用权重 |
| **交战姿态** | `贴脸` · `拉扯` · `弹射` · `苟活` | 控制接敌距离、卡墙角折射盲射或避战发育倾向 |
| **选敌逻辑** | `打近的` · `补残血` · `截打卡` | 视野内多目标出现时的集火优先级 |
| **残血反应** | `保命` · `拼命` · `临死打卡` | 生命低于 `30%` 时的应激行为切换 |
| **团队协同** *(组队)* | `抱团` · `分推` | 协同队友形成交叉火力或分路控图 |

---

## 🏗️ 技术架构

前后端共享同一套确定性数值与迷宫内核（`@tank-war/shared`），无缝适配 **Node.js 单体服务** 与 **Cloudflare Workers + Durable Objects** 全球边缘架构：

```mermaid
flowchart TB
    subgraph Client["前端界面 (client/)"]
        UI["React 19 + TypeScript<br/>十维雷达图 · 徽章矩阵 · 阶段进度条"]
        Canvas["HTML5 Canvas 2D 渲染器<br/>帧间插值 · 粒子特效 · Web Audio 音效"]
    end

    subgraph Shared["共享核心 (shared/)"]
        Config["10 维数值 · 30 徽章 · 10 种 AI 流派"]
        Mazes["20 张确定性 BFS 连通校验迷宫"]
        Proto["强类型 WebSocket 通信协议"]
    end

    subgraph NodeBackend["本地 / 自托管后端 (server/)"]
        Express["Express 4 + ws 服务"]
        RM["RoomManager + BattleSimulation (30Hz)"]
    end

    subgraph EdgeBackend["边缘联机后端 (worker/)"]
        CFW["Cloudflare Worker 路由层"]
        DO["TankRoomDO (Durable Object + SQLite)"]
    end

    Client <-->|"HTTP / WebSocket"| Express
    Client <-->|"HTTP / WebSocket"| CFW
    CFW --> DO
    Client --> Shared
    Express --> RM --> Shared
    DO --> Shared
```

### 目录结构

```text
Tank War/
├── client/                  # React 19 + Vite 前端界面、十维雷达图、Canvas 渲染与音效
├── server/                  # Node.js Express + WebSocket 服务、房间管理与 30Hz 物理/AI 引擎
├── shared/                  # 前后端共享类型、10 维数值配置、20 张迷宫生成与通信协议
├── worker/                  # Cloudflare Workers + Durable Objects (TankRoomDO) 边缘房间实现
├── scripts/                 # Windows 一键启动脚本 (launch.ps1) 与 Cloudflare 部署脚本
├── docs/images/             # README 实机演示截图
├── .github/                 # CI 自动化测试、Issue 表单与 PR 模板
├── GAME_DESIGN.md           # 初版游戏设计文档（GDD v1.0 设计基线）
└── package.json             # npm workspaces 根配置
```

---

## 🚀 快速开始

### 环境要求

- **Node.js** `>= 20`（推荐 LTS）
- **npm** `>= 10`

### 1. 克隆并安装依赖

```bash
git clone https://github.com/SynCheng/tank-war.git
cd tank-war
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

生产模式下由 Node 服务端统一托管静态前端与 WebSocket，默认访问 `http://localhost:3001`（可通过 `.env` 中的 `PORT` 变量自定义端口，参考 [`.env.example`](.env.example)）。

### Windows 一键启动脚本

仓库根目录提供了面向 Windows 的批处理脚本（基于 [`scripts/launch.ps1`](scripts/launch.ps1)）：

- `启动坦克大战.bat` — 自动检查依赖/构建并启动本地服务，输出本机与局域网联机地址
- `重新构建并启动.bat` — 强制重新编译后重启服务
- `停止坦克大战.bat` — 停止占用的本地服务进程

---

## 🧪 测试与平衡性基准

构建后可运行 `npm run test:experience` 检查构筑、训练、每日奖励、复盘和缓存边界，运行 `npm run test:replay` 检查真实模拟中的高光覆盖率。参见 [v2.1 平衡实验与复现方法](docs/balance-v2.1.md)。

```bash
# 运行房间管理回归测试、战斗模拟单元测试与多迷宫无头对抗测试
npm run test:sim

# 运行 10 维前中后期流派平衡性基准测试
npm run bench:sim

# 检查 Cloudflare Worker 类型
npm run typecheck -w worker
```

---

## ☁️ 部署至 Cloudflare Workers

项目内置了完整的 Cloudflare Workers + Durable Objects（SQLite 存储）配置（[`worker/cloudflare.config.ts`](worker/cloudflare.config.ts)）。

> 部署前请根据你自己的域名情况修改 `worker/cloudflare.config.ts` 中的 `domains` 字段（或移除自定义域名仅使用 `workers.dev`）。

```bash
# 本地启动 Cloudflare Worker 开发环境
npm run dev:cf

# 构建 shared、client 与 worker 资源
npm run build:cf

# 登录 Cloudflare 后执行部署
npx cf login
npm run deploy:cf
```

---

## 🤝 参与贡献

欢迎提交 Issue 或 Pull Request！请查阅 [`CONTRIBUTING.md`](CONTRIBUTING.md) 了解代码目录划分、开发调试命令与测试规范。

---

## 📄 开源协议

本项目基于 [MIT License](LICENSE) 开源。Copyright © 2026 Siyuan Cheng.

<div align="center">
  <sub>如果这个项目对你有帮助，欢迎点亮右上角的 ⭐ Star 支持一下！</sub>
</div>

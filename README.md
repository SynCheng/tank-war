<div align="center">

<img src="client/public/favicon.png" width="108" alt="Tank War Logo" />

# Tank War

**NBA 2K-Style Build Crafting × Real-Time 2D Maze Tank Auto-Battler**

*Design your 10-dimension tank build, unlock 30 transformative badges, program a 5-axis AI brain, and watch autonomous ricochet battles unfold in real time.*

<p>
  <a href="https://tankwar.bond">
    <img src="https://img.shields.io/badge/Play_Online-tankwar.bond-FF5A1F?style=flat-square&logo=cloudflare&logoColor=white" alt="Play Online" />
  </a>
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/Cloudflare_Workers-Durable_Objects-F38020?style=flat-square&logo=cloudflareworkers&logoColor=white" alt="Cloudflare Workers" />
  <a href="https://github.com/SynCheng/tank-war/releases">
    <img src="https://img.shields.io/github/v/release/SynCheng/tank-war?style=flat-square&color=18181B" alt="Latest Release" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-18181B?style=flat-square" alt="MIT License" />
  </a>
</p>

<p>
  <strong>English</strong> | <a href="README.zh-CN.md">简体中文</a>
</p>

<p>
  <a href="https://tankwar.bond">🎮 Play Live Demo</a> •
  <a href="#-screenshots">📸 Screenshots</a> •
  <a href="#-core-mechanics">🧠 Mechanics</a> •
  <a href="#%EF%B8%8F-architecture">🏗️ Architecture</a> •
  <a href="#-quick-start">🚀 Quick Start</a> •
  <a href="#%EF%B8%8F-deploy-to-cloudflare-workers">☁️ Cloudflare Deploy</a>
</p>

</div>

---

**Tank War** is an instant-play browser multiplayer strategy game combining **NBA 2K build crafting** with **Tank Trouble-inspired 2D ricochet maze combat**.

Instead of manually driving or aiming, you act as the **tactical commander** behind the scenes: during secret prep rounds, allocate **10 attribute dimensions**, unlock **30 Bronze / Silver / Hall of Fame badges**, manage **interest economy**, and configure a **5-axis Tank Brain**. Once battle begins, the server-authoritative 30Hz physics & Utility AI engine takes over—calculating A\* maze pathfinding, multi-bounce bank shots, checkpoint contests, respec chests, and shrinking poison zones.

---

## 📸 Screenshots

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/home.png" alt="Tank War Home Screen" />
      <br />
      <sub><strong>Tactical Blueprint Home</strong> — Live autonomous maze battle background & 1-click solo or room deploy</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/lobby.png" alt="Multiplayer Lobby" />
      <br />
      <sub><strong>Multiplayer Lobby</strong> — Invite links, FFA (2–8) or Team (2–4 squads) modes, 4 AI tiers</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/prep.png" alt="10-Dimension Build & Tank Brain Prep" />
      <br />
      <sub><strong>Secret Prep Deck</strong> — 10-axis Radar, 30 Badges (Bronze/Silver/HoF), Interest Economy & 5-axis Tank Brain</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/battle.png" alt="Real-Time 2D Maze Battle" />
      <br />
      <sub><strong>Real-Time Maze Arena</strong> — Checkpoints, respec chests, destructible walls, turrets & live kill feed</sub>
    </td>
  </tr>
</table>

---

## ✨ Key Features

- **10 Attributes & 30 Transformative Badges**: Invest points across **Firepower, Ballistics, Fire Rate, Mobility, Armor, Tactics, Precision, EMP, Engineering, and Sustain**. Thresholds at `3 / 6 / 9` unlock **Bronze / Silver / Hall of Fame (HoF)** perks—from wall-breaching shells and magnetic ricochets to mini sentry turrets and EMP overloads.
- **5-Axis "Tank Brain" AI Configurator**: Tune how your autonomous tank thinks via **Primary Goal**, **Engage Stance**, **Target Priority**, **Low-HP Reaction**, and **Team Synergy**.
- **Auto-Battler Economy & Mind Games**: Every commander starts with `100 HP` and `12` opening points. Earn `+1` interest per `6` saved points (up to `+3`), weigh tiered upgrade costs (`1 / 2 / 3` pts) with a **max 2 Hall of Fame lines** cap, capture map checkpoints (`+1` / `+2`), grab **Respec Chests** for atomic late-game pivots, and deduce opponents' hidden builds strictly from live combat clues.
- **2–8 Player FFA & Team Modes + 10 AI Personas**: Create a shareable room code in one click, or launch solo anytime against **10 distinct AI archetypes** across **4 difficulty tiers** (`Rookie`, `Pro`, `All-Star`, `Hall of Fame`).
- **20 Verified Procedural Mazes**: Seeded DFS + loop-carved arenas (`12×8` to `15×9`) guaranteed 100% BFS-connected with balanced flanking corridors and 8 fair spawn points.
- **Dual Backend Architecture**: Run locally/LAN on **Node.js + Express + `ws`**, or deploy globally to **Cloudflare Workers + Durable Objects (SQLite)** with the exact same shared simulation core.

---

## 🎮 Core Mechanics

### Round Loop

```mermaid
flowchart LR
    A["Lobby<br/>2-8 Players / AI<br/>FFA or Team"] --> B["Secret Prep (25s)<br/>10-Dim Attributes · 30 Badges<br/>5-Axis Tank Brain · Interest & Respec"]
    B --> C["30Hz Authoritative Battle<br/>A* Pathing · Ricochet Raycasts<br/>Checkpoints · Chests · Poison Zone"]
    C --> D["Round Summary<br/>Placements · Commander HP Loss<br/>Base +2 · Kills · MVP/SVP · Interest"]
    D -->|"Survivors > 1"| B
    D -->|"Last Survivor / Team"| E["Match End<br/>Build Reveal & Stats"]
```

### 10-Dimension Attributes & 30 Badges

Each attribute scales linearly from level `0` to `10` and unlocks game-changing badges at **`3` (Bronze)**, **`6` (Silver)**, and **`9` (Hall of Fame)**:

<details>
<summary><strong>Click to expand the full 10-Attribute & 30-Badge Matrix</strong></summary>

| Attribute | Per-Level Scaling | Level 3 (Bronze) | Level 6 (Silver) | Level 9 (HoF) |
| :--- | :--- | :--- | :--- | :--- |
| **Firepower** (`火力`) | `+3` damage (`22 → 52`) | **Armor Piercing**: `+5%` target max HP bonus dmg | **HE Splash**: AoE blast on hit or expiry | **Wall Breaker**: Every 3rd shell destroys inner maze walls |
| **Ballistics** (`弹道`) | `+8%` shell speed, `+1` bounce / 2 lvls (`2 → 7`) | **Geometry Master**: AI unlocks 2–3 bounce blind-shot prediction | **Ricochet Amp**: `+25%` dmg per bounce (up to 3 stacks) | **Magnetic Curve**: Bounced shells gently home onto nearby foes |
| **Fire Rate** (`射速`) | `-6%` reload (`1.85s` base), `+1` mag / 3 lvls (`3 → 6`) | **Double Burst**: Quick 2-round burst every 3rd shot | **Fan Barrage**: Fires 3-shell spread (`46%` dmg each) | **Frenzy Reaper**: Kills refill mag & trigger `4s` 2× fire rate |
| **Mobility** (`机动`) | `+6%` move speed (`120 px/s` base), `+8%` turn speed | **Nimble Evade**: Enhanced AI incoming-shell sidestepping | **Tactical Dash**: Auto short dash every `6s` to dodge/contest | **Phantom Step**: `-20%` hitbox at full speed; blocks 1 direct hit / `5s` |
| **Armor** (`装甲`) | `+15` max HP (`100 → 250`) | **Blast Liner**: `70%` reduced self-ricochet & self-splash dmg | **Regen Shield**: Regenerate `6 HP/s` after `4s` out of combat | **Unyielding Bastion**: Survive 1 non-poison lethal hit at `1 HP` (`1.25s` invuln + clear bullets) |
| **Tactics** (`战术`) | `+8%` capture speed (`2.40s` base), `+8%` vision (`260px` base) | **Fast Hack**: `+25%` capture speed; progress held `2s` off-point | **Optical Camo**: Semi-stealth while stationary or capping (`-55%` detect range) | **Prophet Bounty**: Predicts next spawn `3s` early; `+1` extra point per capture |
| **Precision** (`火控`) | `+3%` crit rate (`0 → 30%`), `-7%` aim jitter | **Steady Aim**: Zero spread while turning/moving; `-18%` recovery | **Weakpoint Crit**: `1.6×` crit dmg; 2× crit rate vs capping or `≥70%` HP foes | **Piercing Sniper**: Every 4th shot is a high-speed piercing beam |
| **EMP** (`电磁`) | `+2.5%` hit slow (`1.2s`), `+5%` CC resist | **Disrupt Shock**: Hits regress enemy cap by `25%` & slow reload | **EMP Field**: `86px` aura slows nearby enemy move & turn by `20%` | **Overload Pulse**: Every `8s` silences nearby foes (`0.8s`) & clears up to 2 shells |
| **Engineering** (`工程`) | `-6%` gadget CD, `+10%` gadget dmg/HP, `+0.8%` DR (cap `8%`) | **Proximity Mine**: Plants visible mine every `9s` (max 2, `30%` slow) | **Orbit Shield**: Rotating shield every `8s` blocks 1 incoming shell | **Mini Turret**: Deploys an automated sentry turret at maze junctions |
| **Sustain** (`续航`) | `+3%` lifesteal (`0 → 30%`), `+3%` poison dmg resist | **Blood Harvest**: Restores `20%` max HP on every tank kill | **Overheal Siphon**: Excess healing converts up to `35 HP` temporary shield | **Blood Surge**: 2× lifesteal below `40%` HP; hits speed up reload |

</details>

### 5-Axis Tank Brain & Economy

| Strategy Axis | Options | Tactical Impact |
| :--- | :--- | :--- |
| **Primary Goal** | `Capture` · `Hunt` · `Treasure` · `Balanced` | Controls macro A\* destination priority (checkpoints, enemies, respec chests, or dynamic score) |
| **Engage Stance** | `Rush` · `Kite` · `Ricochet` · `Stealth` | Governs combat spacing, wall-angle bank-shot positioning, and avoidance |
| **Target Priority** | `Nearest` · `Low HP` · `Capturing` | Selects focus target when multiple enemies enter sight/radar range |
| **Low-HP Reaction** | `Survive` · `Berserk` · `Suicide Cap` | Overrides behavior below `30%` HP (disengage, all-in trade, or rush nearest checkpoint) |
| **Team Synergy** *(Team)* | `Group` · `Split` | Coordinates teammates for crossfire pushes or multi-checkpoint map control |

- **Economy & Streaks**: `12` starting points → `+2` base points per round + `+1` per kill + `+1`/`+2` per checkpoint + `+1` interest per `6` unspent points (max `+3`) + win/loss streak bonuses + `MVP (+2)` / `SVP (+1)` round awards. Upgrades follow tiered point costs (`Lv 1–3: 1 pt`, `Lv 4–6: 2 pts`, `Lv 7–10: 3 pts`) with up to **`2` Hall of Fame (`Lv 9+`)** lines per build.
- **Respec Coupons**: Grabbing a mid-round Respec Chest grants a coupon allowing an atomic draft refund & pivot during any future prep phase.

---

## 🏗️ Architecture

Tank War runs a **single deterministic TypeScript simulation** (`@tank-war/shared` + `BattleSimulation`) across two interchangeable backends—either a stateful Node.js server or Cloudflare Workers backed by per-room Durable Objects.

```mermaid
flowchart TB
    subgraph Client["Frontend (client/)"]
        UI["React 19 + TypeScript UI<br/>10-Dim Radar · Badge Matrix · Stage Bar"]
        Canvas["HTML5 Canvas 2D Renderer<br/>Interpolation · VFX · Web Audio SFX"]
    end

    subgraph Shared["Shared Core (shared/)"]
        Config["Attributes, 30 Badges & 10 AI Personas"]
        Mazes["20 Deterministic BFS-Verified Mazes"]
        Proto["Typed WebSocket Protocol"]
    end

    subgraph NodeBackend["Self-Hosted Runtime (server/)"]
        Express["Express 4 + ws Server"]
        RM["RoomManager + BattleSimulation (30Hz)"]
    end

    subgraph EdgeBackend["Edge Runtime (worker/)"]
        CFW["Cloudflare Worker Router"]
        DO["TankRoomDO (Durable Object + SQLite)"]
    end

    Client <-->|"HTTP / WebSocket"| Express
    Client <-->|"HTTP / WebSocket"| CFW
    CFW --> DO
    Client --> Shared
    Express --> RM --> Shared
    DO --> Shared
```

### Workspace Layout

```text
Tank War/
├── client/                  # React 19 + Vite frontend, 10-dim radar, Canvas 2D & Web Audio SFX
├── server/                  # Node.js Express + ws server, RoomManager, 30Hz physics & AI engine
├── shared/                  # Shared types, 10-attr/30-badge config, 20 maze generators & WS protocol
├── worker/                  # Cloudflare Workers + Durable Objects (TankRoomDO) edge backend
├── scripts/                 # Windows launcher (launch.ps1) & Cloudflare deploy script
├── docs/images/             # README screenshots & visual assets
├── .github/                 # CI workflow, issue forms & PR template
├── GAME_DESIGN.md           # Original Game Design Document (GDD v1.0 baseline)
└── package.json             # npm workspaces root configuration
```

---

## 🚀 Quick Start

### Prerequisites

- **Node.js** `>= 20` (LTS recommended)
- **npm** `>= 10`

### 1. Clone & Install

```bash
git clone https://github.com/SynCheng/tank-war.git
cd tank-war
npm install
```

### 2. Development Mode (Hot Reload)

Starts both the Node.js backend (`:3001`) and Vite dev server (`:5173`, proxying `/api` and `/ws`):

```bash
npm run dev
```

Open `http://localhost:5173` in your browser.

### 3. Production Build & Start

```bash
npm run build
npm run start
```

Serves the compiled frontend and WebSocket server on `http://localhost:3001` (configurable via `PORT` in `.env`, see [`.env.example`](.env.example)).

### Windows One-Click Launchers

Double-click scripts in the project root (powered by [`scripts/launch.ps1`](scripts/launch.ps1)) print both `localhost` and LAN IPv4 invite addresses:

- `启动坦克大战.bat` — Auto-checks dependencies/build and launches the server + browser
- `重新构建并启动.bat` — Stops existing instance, rebuilds, and restarts
- `停止坦克大战.bat` — Stops the running local server

---

## 🧪 Testing & Balance Benchmarks

```bash
# Run RoomManager, BattleSimulation unit tests & multi-maze headless simulations
npm run test:sim

# Run 10-attribute early/late HoF build balance benchmark
npm run bench:sim

# Typecheck Cloudflare Worker & Durable Object bindings
npm run typecheck -w worker
```

---

## ☁️ Deploy to Cloudflare Workers

Tank War ships with a ready-to-deploy **Cloudflare Workers + Durable Objects (SQLite)** setup in [`worker/cloudflare.config.ts`](worker/cloudflare.config.ts).

> Update or remove the `domains` field in `worker/cloudflare.config.ts` if you want to deploy strictly to your `*.workers.dev` subdomain.

```bash
# Run local Cloudflare Worker dev server
npm run dev:cf

# Build shared, client, and worker bundles
npm run build:cf

# Authenticate with Cloudflare and deploy
npx cf login
npm run deploy:cf
```

---

## 🤝 Contributing

Contributions are always welcome! Please check [`CONTRIBUTING.md`](CONTRIBUTING.md) for development guidelines, testing checklists, and where gameplay modules live.

---

## 📄 License

Distributed under the [MIT License](LICENSE). Copyright © 2026 Siyuan Cheng.

<div align="center">
  <sub>If you enjoy Tank War or find its deterministic Canvas + Durable Objects architecture useful, consider giving the repo a ⭐!</sub>
</div>

# Changelog

All notable changes to **Tank War** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.0.0] - 2026-12-14

### Added
- **10-Dimension Build System & 30 Badges**: Firepower, Ballistics, Fire Rate, Mobility, Armor, Tactics, Precision, EMP, Engineering, and Sustain, unlocking Bronze (`3`), Silver (`6`), and Hall of Fame (`9`) badges with dynamic NBA 2K-style archetype titles.
- **5-Axis Tank Brain Strategy**: Primary Goal, Engage Stance, Target Priority, Low-HP Reaction, and Team Synergy driving Utility AI + A* pathfinding + multi-bounce raycast prediction.
- **Auto-Battler Economy & Elimination**: Commander `100` HP elimination system, `12` opening points, `+1` interest per `10` saved points (up to `+5`), win/loss streaks, MVP/SVP bonuses, secret prep phase, and Respec Coupons.
- **20 Verified Maze Maps & Dynamic Arena Events**: Deterministic DFS + loop-carved mazes (`12×8` to `15×9`) with normal/golden checkpoints, respec chests, destructible walls, and shrinking poison zone.
- **Multiplayer & AI Opponents**: 2–8 player Free-For-All (FFA) and 2–4 team modes, one-click invite links, 10 AI personas across 4 difficulty tiers (`Rookie`, `Pro`, `All-Star`, `Hall of Fame`).
- **Dual Backend Architecture**: Local/LAN Node.js (`Express` + `ws`) server and edge deployment via Cloudflare Workers + Durable Objects (`TankRoomDO` with SQLite storage).
- **Tactical Blueprint UI & Audio**: React 19 + HTML5 Canvas 2D arena, 10-axis radar chart, interactive badge hover popovers, stage timeline bar, and procedural Web Audio SFX.

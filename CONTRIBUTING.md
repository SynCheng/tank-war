# Contributing to Tank War

Thank you for your interest in contributing to **Tank War**! Whether you are fixing a physics edge case, tuning badge balance, adding a maze blueprint, or polishing the Tactical Blueprint UI, we welcome your pull requests.

## Repository Structure

Tank War is organized as an npm workspaces monorepo:

```text
Tank War/
├── shared/    # Shared TypeScript types, 10-attr/30-badge rules, 20 maze generators, WS protocol
├── server/    # Authoritative 30Hz physics/AI engine, Express + ws server, simulation tests
├── client/    # React 19 + Vite + HTML5 Canvas 2D renderer + Web Audio SFX
├── worker/    # Cloudflare Workers + Durable Objects (TankRoomDO) edge backend
└── scripts/   # Windows launcher & Cloudflare deployment helper
```

## Development Setup

### Prerequisites

- **Node.js** `>= 20` (LTS recommended)
- **npm** `>= 10`

### Common Commands

```bash
# Install all workspace dependencies
npm install

# Start both Node server (:3001) and Vite client (:5173) with hot reload
npm run dev

# Build all packages (shared -> server -> client)
npm run build

# Run headless simulation, RoomManager, and multi-maze regression tests
npm run test:sim

# Run 10-attribute build balance benchmark across early & late HoF builds
npm run bench:sim

# Typecheck & run Cloudflare Workers locally
npm run typecheck -w worker
npm run dev:cf
```

## Where to Make Changes

- **Attributes, Badges, AI Personas & Constants**: `shared/src/config.ts` and `shared/src/types.ts`
- **Maze Generation**: `shared/src/mazes.ts` (all mazes are seeded, 100% BFS-connected, with 17%–25% loop ratio)
- **Combat Physics, Projectiles & Tank Brain AI**: `server/src/engine/simulation.ts`, `geometry.ts`, `pathfinding.ts`
- **Room Lifecycle, Economy & Reconnect Security**: `server/src/roomManager.ts`, `server/src/wsDispatcher.ts`
- **UI & Canvas Rendering**: `client/src/components/`

> **Important:** `shared/` is consumed by `server/`, `client/`, and `worker/`. After modifying files in `shared/src/`, run `npm run build -w shared` (or `npm run build`) so downstream packages pick up the updated `.d.ts` and JS outputs.

## Pull Request Guidelines

1. Keep changes focused and well-scoped.
2. Run the full verification suite before opening a PR:
   ```bash
   npm run build
   npm run typecheck -w worker
   npm run test:sim
   ```
3. If your change affects combat balance, attributes, or badges, run `npm run bench:sim` and include the benchmark summary in your PR description.
4. Preserve existing documentation and update `README.md` / `README.zh-CN.md` if you change user-facing mechanics or commands.

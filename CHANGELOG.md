# Changelog

All notable changes to **Tank War** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [2.1.0] - 2026-12-21

### Added
- Three 12-point openings with cost, badge and interest previews. Save and compare up to twelve builds per local profile.
- Live private vitals, order and module status, battle feed, tank tracking and a five-second death recap with next-round strategy drafting.
- Spawn guidance, personal and team settlement summaries, match review, and best-of-three or best-of-five series for two opposing sides.
- Local practice and daily challenges using the battle engine in a Web Worker. Daily first wins unlock home avatar frames on this device.

### Fixed
- Buffer public highlight clips on receipt, keep the selected event through next-round prep and fall back to text when frames are missing.
- Credit four cosmetic milestones independently of podium placement and display collection progress.
- Added [offline balance experiments](docs/balance-v2.1.md). Live combat and economy defaults are unchanged.

## [2.0.1] - 2026-12-18

### Security & Persistence (P0 Fixes)
- **Strict Battle Snapshot Fog-of-War (`S1`)**: Normalized all tank and sentry turret `hp/maxHp` and `ammo/maxAmmo` in public `battle:snapshot` to `0..100` percentages (`maxHp=100, maxAmmo=100`), preventing reconstruction of exact opponent Armor, FireRate, or Engineering levels while keeping single-pass public serialization; each player's own exact vitals are sent privately via `battle:private` (`selfVitals`).
- **Idempotent Pre-Match Guest Provisioning (`S2`)**: Added `POST /api/auth/guest` with client-side deduplication so first-time visitors automatically obtain a durable guest profile & `HttpOnly` cookie before creating/joining any room, ensuring first victories are always recorded and preserved on registration; explicitly distinguishes `guest_pending`, `synced`, and `offline` states.
- **Transactional Replayable Match Reward Ledger (`S3`)**: Added `transaction()` and atomic `batch()` to `SqlExecutor` (`BEGIN IMMEDIATE..COMMIT` + `busy_timeout=5000` on Node SQLite; native `db.batch()` on Cloudflare D1). Upgraded `match_reward_ledger` with `pending/applied` status, `apply_nonce`, full event payload persistence, automatic schema migration, startup replay, Node shutdown draining, Cloudflare DO `ctx.waitUntil()`, and multi-attempt post-match client sync.
- **Atomic Loadout CAS & Guest Merge Ownership (`S4`)**: Enforced compare-and-swap (`WHERE id = ? AND profile_version = ?`) on `equipCosmetics` (returning `409 Conflict` with latest profile on concurrent writes), transactional guest-to-registered upgrades, atomic guest ownership claiming (`WHERE merged_into_profile_id IS NULL`) during `confirmLogin`, late-reward forwarding along `merged_into_profile_id`, and server-confirmed room cosmetic sync.
- **Unified Auth Rate Limiting, Production Mailer Safety & Atomic Tokens (`S5`)**: Upgraded rate limiting to atomic SQLite upsert counters and unified password-auth limits across `previewLogin`, `confirmLogin`, `changePassword`, and `bindEmail`. Disabled plaintext email link fallback/logging when `RESEND_API_KEY` is unconfigured in production (`503`). Made email verification and password reset tokens atomically single-use (revoking prior tokens and guarding against stale pending-email overwrites).
- **HTTP CORS/CSRF & WebSocket Origin Allowlist (`S6`)**: Added `server/src/account/originPolicy.ts` supporting `PUBLIC_ORIGIN` and `ALLOWED_ORIGINS`, replacing unrestricted CORS reflection and enforcing WebSocket handshake `Origin` validation (`403 Forbidden`) across both Node.js and Cloudflare Workers.

### Fixed & Improved
- **Accurate Round-End Interest Badge (`F3`)**: `round_end` now reports exact settled `pointsInterest` from `placements` / `memberBreakdowns` (or `—` when viewer did not participate) instead of recomputing from post-payout balance.
- **Non-Overlapping Unified Prep Layout (`V1`)**: Desktop (`>=961px`) prep drawer now uses a 3-column non-overlapping flex layout (`356px` drawer | unobstructed 16:9 live map | `216px` rank rail) with a sticky compact action bar and `十维加点 / 大脑·底牌` tabs so attributes start on the first screen; narrow/mobile (`<=960px`) pins the live 16:9 map at top with a tabbed lower workspace (`整备加点 / 指挥官血榜`).
- **Multiplayer Readiness, Prep Lock & Match UX (`F1`, `F2`, `F4`, `F6`, `L2`)**: Enforced multiplayer `rosterReady` check consistently on `room:start`; locked tactical module, commander order, ready button, and `R` shortcut uniformly under `prepFastStartLocked` with live countdown text; stopped `highlightBuffer` from playing unrelated end-of-round frames when early highlights age out; separated current settled map vs next-round preview labels and historical modal button copy; restored independent Horn Mute in `MatchTopBar` and non-unmuting bell preview; fixed `RulesModal` card canvas overflow, `ArenaPreviewCard` spawn copy, and touch badge tiered-cost checks.
- **Benchmark & CI Gate Accuracy**: Fixed `econBench.ts`, `perfBench.ts`, `balanceBench.ts` (`80s` timeout threshold, 7-arena label), and `RoomManager.fastForwardBots` (`launching` phase transition) to fail fast if matches do not complete, and made `accountStoreTest.ts` 100% self-contained with full S1–S6 / F1–F3 regression coverage.

## [2.0.0] - 2026-12-18

### Added
- **Two-Step Room Flow & Poster Roster (`LobbyView`, `PosterAvatar`, `LaunchSequenceOverlay`)**: Split pre-match setup into Room Settings → Poster Roster (`lobbyStep: 'settings' | 'roster'`), where every player displays a portrait poster card, can switch teams, swap equipped posters, preview teammates'/opponents' equipped poster + board combo, and confirm roster readiness before the host triggers a 1.5s launching sequence (`launching` phase). Quick Solo jumps directly from Home into the launch sequence and Round 1 prep.
- **Unified Map Stage & On-Map Prep/Settlement (`UnifiedMatchStage`, `PrepMapCanvas`, `MatchTopBar`, `CommanderRankRail`, `RoundStatsDrawer`, `InterestBadge`)**:
  - Prep now renders directly on the live next-round maze canvas with all participants' identities and locked spawn positions publicly visible (opponent builds, HP, range, modules, and badges remain strictly hidden), a collapsible left-side build drawer, persistent top round/phase/countdown HUD, right-hand HP-sorted Commander Rank Rail (grouped by team with shared team HP bar and streak flame), bottom-right interest tooltip badge, and expandable round damage/damage-taken drawer (primary value = post-mitigation hull HP lost, hover/click shows shield absorbed and per-cause breakdown).
  - Round end settles directly on the map (`4s` classic / `3s` turbo) with choreographed HP-drop and rank-shift animations before transitioning straight into the next map's prep, while retaining previous-round details and highlight replay.
- **3-Second Fast-Start Lock & Countdown Bell (`sfx.ts`, `roomManager.ts`)**: When all humans mark Ready with more than `3s` left in prep, the timer clamps and locks to `3s` (never extending if `<= 3s` remains), accompanied by synthesized metallic 3-2-1 countdown chimes with an independent bell volume control.
- **5-Tier Bot AI & `ultra` Difficulty (`AiStrengthSelector`, `simulation.ts`, `roomManager.ts`)**: Upgraded bot difficulty to 5 tiers (`low`, `medium`, `high`, `xhigh`, `ultra`, with legacy compatibility mapping from `rookie`/`pro`/`all_star`/`hof`) and added an animated thinking-pulse strength bar. `ultra` uses purely public battlefield information for hazard/canister avoidance & focus, poison-rim survival, ETA checkpoint contesting, team anti-double-chase, and public-clue prep adaptation.
- **Lightweight Accounts, Cloud Saves & Guest Progress Merge (`server/src/account/*`, `worker/src/d1Store.ts`, `AccountPanel`)**: Added username + password accounts (PBKDF2-SHA256 + `HttpOnly` `SameSite=Lax` sessions + CSRF origin check), optional email binding/verification/password reset via pluggable Resend mailer, cross-device cloud saves on Node.js native `node:sqlite` (and Cloudflare D1), and seamless guest progression (upgrading to a new account keeps all progress; signing into an existing account merges newly unlocked cosmetics without overwriting wins or equipped loadout).
- **Cosmetics Collection & 16:9 Dynamic Board Backgrounds (`shared/src/cosmetics.ts`, `CollectionModal`, `boardRenderer.ts`)**: Shipped **11 Posters** (3 Tank blueprints/assaults, 5 AI Gijinka designs, 3 Anime characters) and **8 Dynamic 16:9 Top-Down Boards** with a central low-contrast combat safe zone and phase-reactive outer-rim ambient effects, unlockable via progression milestones, awards, special feats, or a repeatable SHA-256-verified collection redeem code.
- **Version-Synced Visual Rulebook (`shared/src/rulebookData.ts`, `RulesModal.tsx`, `rulebookTest.ts`)**: Rebuilt the Rules modal from single-source-of-truth runtime constants synced to the current version and active room settings, with animated first-screen gameplay cards and automated drift tests.

### Changed
- **Runtime Requirement**: Node.js server now requires **Node.js >= 22** for built-in `node:sqlite` persistence (`deploy/deploy.sh` updated with `EnvironmentFile=-/etc/tank-war.env` support and graceful SQLite shutdown on `SIGTERM`/`SIGINT`).
- **Automated Test Suite**: Added `server/src/rulebookTest.ts` and `server/src/accountStoreTest.ts` alongside expanded `roomManagerTest.ts` and 8-player all-`ultra` `perfBench.ts` coverage.

### Fixed
- Corrected `CHANGELOG.md` v1.5.0 note for Chain Energy Canister base damage (`24` → `34`, matching `ENERGY_CANISTER_CONSTANTS`).

## [1.5.0] - 2026-12-16

### Added
- **Chain Energy Canisters Arena Rule (`energy_canisters`, `#14` & `#18`)**: Added the 6th special shifting-arena mechanic—3 verified destructible plasma canisters per map that enter an irreversible `0.65s` priming telegraph on bullet hit, detonate in an `88px` radius (`34` damage, `0.55×` repeat-hit decay), and trigger up to 2-hop chain explosions (`0.28s` stagger). Includes Team mode accident attribution (`hazard` on friendly-fire blast), AI blast avoidance + opportunistic enemy-near-canister detonation, and a rebalanced 20-map pool (`3 absorber + 3 overload + 3 fragile + 2 portal + 2 boost + 2 canisters + 5 classic = strict 25% classic`).
- **Optional 3-Second Highlight Replay (`client/src/game/arena/highlightBuffer.ts`, `HighlightReplayCard.tsx`)**: Server-side weighted highlight selector picks 1 verifiable moment per round (`low_hp_clutch`, `bastion_comeback`, `self_ricochet`, `hazard_reversal`, `triple_ricochet`, `posthumous_kill`) while the client records a zero-extra-bandwidth 15Hz ring buffer (~6s) for a collapsible mini-canvas replay (`1× / 0.5×` slow-mo) on Round Summary with graceful text-only fallback on reconnect.
- **Leader Bounty Mutator (`bounty_hunt`)**: Opt-in party mutator (OFF in Classic/Turbo for zero competitive regression; ON in `欢乐派对` FFA) activating on Round 4+ when ≥ 4 FFA players are alive and the leader's normalized progress gap is ≥ `0.09` (auto-closes at ≤ 2 players). Adds `追悬赏` (`bounty`) to `BrainStrategy.targetPriority` (weighted within `≤ 260px`) and rewards the bounty killer with an instant one-time tactical surge (full ammo + `30` 10s temp shield + `25%` HP heal, zero permanent points).
- **Host Party Mutators & 3 One-Click Presets (`shared/src/partyMutators.ts`)**: Added `classic`, `turbo`, and `party` presets across Home Quick Solo and Lobby Room Settings plus a collapsible 8-mutator panel (max 2 active, server/client conflict validation): `bounty_hunt`, `supply_fiesta`, `fragile_world`, `chaos_arenas`, `mirror_opening`, `rapid_poison`, `tactical_night`, and `one_life`.

### Changed
- **7-Arena Benchmark Coverage (`server/src/perfBench.ts`, `server/src/balanceBench.ts`)**: Extended 8-player tick/packet benchmarks and stance/opening matrices to cover all 7 arena rules (`energy_canisters` included; `avg 0.237ms / P95 0.686ms / P99 1.013ms`, public snapshot `avg 5,571B`, `battle:private` push rate `3.34%`).

## [1.4.0] - 2026-12-16

### Added
- **One-Shot Commander Orders (`shared/src/commanderOrders.ts`, `prep:setCommanderOrder`, `battle:triggerOrder`)**: Available from Round 1 (defaulting to `Emergency Retreat` + smart auto-trigger), each player selects one 3-second tactical macro override per round (`Emergency Retreat`, `All-Out Contest`, or `Focus Fire`) with dual-mode manual (`Q` / single battle button) + smart crisis auto-trigger execution. Hosts can toggle `allowManualCommanderOrder` in Lobby settings to enforce auto-only competitive rooms. Triggers take effect cleanly on the next AI macro decision window (never twitch-based direct control), display a public 3s pulsing halo/badge and feed alert, and are symmetrically equipped by `Pro` / `All-Star` / `HoF` bots.
- **Tank Horn (`battle:honk`, `battle:horn`)**: Lightweight zero-snapshot-bloat party horn (`H` key or battle button) with 4 synthesized WebAudio variants (`normal`, rapid double-tap `double`, dead/spectator `glitch`, and post-battle linger `victory`), canvas ripple rings, 180ms hull jiggle, comic bubbles, server-side rate limiting (`1.5s` participants / `4.0s` eliminated spectators), max 2 concurrent audio voices, alert ducking, and an independent horn mute toggle.
- **End-of-Match Fun Awards & Room Session Series Tracker (`MatchEndView.tsx`, `room:resetSeries`)**: Awards up to 3 verifiable non-economic honor titles per match (`医学奇迹`, `我杀我自己`, `几何学博士`, `真正的幕后黑手`, `拆迁办主任`, `全自动打卡机`, `就差一点`, `迷宫房东`) prioritizing distinct players, alongside a room-lifetime session series leaderboard that auto-expands after ≥ 2 matches across rematches and lobby returns (with host-only reset).
- **`fastForwardBots()` Stress Benchmark (`server/src/perfBench.ts`)**: Added synchronous full-match bot fast-forward timing verification alongside the 8-player 6-arena tick and packet suite (`avg 647.7ms`, `max 1.33s` across 5-bot full matches).

### Changed
- **Engineering (`turret_engineer`) Balance Calibration & AI Turret Clearing**:
  - Linearized Engineering scaling (`gadgetCdMult` step `0.06 → 0.035` floor `0.65`, `gadgetPowerMult` step `0.10 → 0.06`), lowered `Mini Sentry Turret` base HP (`60 → 40`), added a `16s` battery lifetime with a subtle canvas lifespan arc, lengthened turret rebuild cooldown (`12s → 14s`), and raised `Orbit Shield` base cooldown (`8s → 11s`).
  - Added opportunistic enemy turret clearing to `BattleSimulation` AI aiming (strictly when no valid enemy tank shot is available, preventing turrets from acting as ammo-draining taunt decoys).

## [1.3.0] - 2026-12-16

### Added
- **Three New Shifting Arena Mechanics & `3×5 + 5` Map Pool Rebalance (`shared/src/arenaRules.ts`, `server/src/engine/arenaEvents.ts`)**: Rebalanced all 20 deterministic mazes into 5 special rules × 3 maps each (15%) plus 5 classic pure-ricochet arenas (25%), while keeping `ArenaPreviewCard` minimaps and tactical tips in sync:
  - **Fragile Walls (3 maps: `#07/#16/#19`)**: Central load-bearing interior walls show 2-stage crack fractures and crumble on the 3rd normal shell hit (Firepower 9 `Wall Breaker` still breaches in 1 hit), dynamically opening corridors mid-battle.
  - **One-Way Portals (3 maps: `#09/#15/#18`)**: Public directed flank-to-opposite-quadrant tank warp pads with a `6.0s` personal cooldown, exit occupancy guard, 3-segment admissible A* portal routing, and client teleport snap guard (zero cross-wall lerp stretch).
  - **Directional Boost Pads (3 maps: `#03/#05/#14`)**: Dual verified open-corridor lanes offering a capped forward speed floor (`195–235 px/s`, helping heavier builds contest mid-map without runaway mobility scaling), `0.85×` reverse drag, and `0.68× / 1.15×` pathfinding edge costs.
- **One-Time Tactical Pickups (`server/src/engine/tacticalPickups.ts`, `client/src/game/arena/drawArenaPickups.ts`)**: R2+ non-final-duel battles spawn up to 1 contestable tactical supply crate (`15–19s`) with a `2.5s` public drop warning, `1.4s` capture (pauses when contested, zero permanent points), and anti-snowball fair placement that resists leader monopoly—granting **Overload Shield** (`+30` 10s temp shield), **Emergency Resupply** (full ammo + `35%` faster reload for 6s), or **Pulse Core** (auto 85px local bullet-clear on close threat).
- **Unified Single-Slot Round Tactical Modules (`shared/src/tacticalModules.ts`)**: R2+ prep offers 2 temporary single-round runtime triggers (1 arena counterplay + 1 general tactical; zero attribute mutation) directly below the arena preview; trailing players—judged by combined Commander HP and cumulative earned points so banking cannot game the offer—receive a 3rd comeback option (`3-pick-1`). `Pro` / `All-Star` / `HoF` bots now adapt builds, stances, and module picks across all 5 special arena rules.
- **Turbo Mode (`pace: 'classic' | 'turbo'`)**: One-click toggle on Home Quick Solo and Lobby Room Settings providing `60 HP`, `15` opening points, `+3` base points/round, `20s` R1 / `15s` subsequent prep, and `5s` round summary for ~6–8 minute matches that still reach Hall of Fame badges.
- **8-Player Performance & Packet Benchmark (`server/src/perfBench.ts`)**: Added automated benchmark measuring 8-player tick CPU P95/P99, shared public JSON payload size, differential `battle:private` rate, and zero-stuck invariants across all 6 arena rules.

### Changed
- **30Hz Public Snapshot & Differential `battle:private` Split**: Separated private battle state (`selfIntentHint`, `selfDeathRecap`, `prophetHints`, `pickupRadarHint`, `activeModule`) into a low-frequency on-change `battle:private` channel across both Node.js and Cloudflare Durable Objects (`TankRoomDO`), enabling true `1× JSON.stringify` + `N× sendRaw` 30Hz public broadcast (cutting private pushes from `99.84%` to `~3.1%` and reducing average public snapshot size to `~5.5 KB`).
- **Expanded Economy & Balance Harnesses**: Updated `balanceBench.ts` with a 6-arena crossover win-rate matrix and upgraded `econBench.ts` to evaluate both Classic (`100 HP`) and Turbo (`60 HP`) matches alongside comeback and pickup-monopoly metrics.

## [1.2.0] - 2026-12-16

### Added
- **5+5+10 Shifting Arena Rules (`shared/src/arenaRules.ts`)**: Bound two tactical battlefield mechanics across the 20 deterministic mazes while preserving 10 classic pure-ricochet arenas:
  - **Absorber Walls (5 maps: `#04/#07/#11/#17/#19`)**: Indigo energy-dampening interior walls absorb normal, homing, sniper, and HE shells cleanly without bouncing or triggering HE splash; Firepower 9 `Wall Breaker` still breaches them.
  - **Overload Floor Zones (5 maps: `#02/#08/#13/#15/#18`)**: Dual high-value mid-map junctions charge when tanks dwell for `2.2s`, lock into an irreversible `1.0s` blast warning, deal `26` environmental damage (mitigated by shields and Armor 9 `Unyielding Bastion`, attributed as `hazard` with no killer bounty), and enter an `8.0s` cooldown.
- **Public Next-Arena Preview (`ArenaPreviewCard`)**: Moved map selection forward into Round Summary and Prep (`RoomStatePayload.nextArena`) with anti-consecutive-rule shuffling and a blueprint SVG minimap showing walls and special mechanic anchors while keeping spawns, checkpoints, and opponent builds hidden.
- **One-Click / Vote-Based Quick Rematch (`room:voteRematch`)**: Added `再来一局 (x/n)` rematch voting on `MatchEndView` (instant launch for solo+bot rooms) that resets points, attributes, and HP while preserving room config, teams, bots, and each human player's preferred `BrainStrategy`, jumping straight into Round 1 prep.

### Changed
- **Four-Stance AI Rework & Mobility 3 Smoothing**:
  - Rebalanced `rush` (crossfire/reload discipline, close-quarters perpendicular flanking, faster close turret tracking & move-fire stability), `stealth` (real fire-discipline opportunity cost even without `Optical Camo`, 0-bounce scan cap), `ricochet` (verified non-absorber bank-shot corners, 2-bounce scan), and `kite` (tightened `118–185px` spacing band).
  - Smoothed Mobility 3 (`Nimble Evade`) dodge lookahead/range/strength curve (`0.62s` / `166px` / `1.92` at Lv 3 scaling up through Lv 10), eliminating the abrupt bronze cliff while rewarding continued mobility investment.
- **Unified Pathfinder & Geometry Pipeline**: Unified `MazePathfinder.estimatePathDistance()` and `findPathResult()` onto a single turn-penalized, hazard-aware A* edge-cost model with reusable scratch buffers and explicit reachability checks; synced `traceRicochetShot()`, analytical mirror-angle solving, and bullet-dodge reflection against absorber walls.
- **Lightweight Bot Arena Adaptation**: `Pro` / `All-Star` / `HoF` bots now adapt round strategy and point weights in prep when facing Absorber Walls or Overload Zones.
- **Scientific Balance & Economy Benchmarks**: Rebuilt `server/src/balanceBench.ts` (asserted equal tiered-cost budgets, explicit `all_star` micro, seeded PRNG, 20-map rotation, build × arena crossover matrix) and `server/src/econBench.ts` (driven by real `RoomManager` full matches).

## [1.1.1] - 2026-12-15

### Added
- **Linux VPS Deployment Kit (`deploy/`)**: Added one-click Linux deployment/update script (`deploy/deploy.sh`), `systemd` service template (`deploy/tank-war.service`), Caddy HTTPS/WebSocket reverse-proxy template (`deploy/Caddyfile`), and deployment guide (`deploy/README.md`).
- **Inline Rules Button & Context (`RulesButton`)**: Moved the in-room rules trigger inline into the Lobby, Stage Timeline, Prep Spectator, and Match End headers while keeping the floating button on the Home screen.

### Changed
- **Home & Cross-Stage UI Polish**: Redesigned the Home screen with a custom geometric `TankWordmark` SVG header, one-click quick-mode presets (`4/6/8 FFA`, `2v2 Team`), and a pause/resume toggle for the live background battle simulation.
- **Native `<dialog>` Rules Modal & Responsive Layouts**: Migrated `RulesModal` to a native `<dialog>` element that automatically closes on phase transitions, refined Lobby/Prep/Round Summary responsive layout & horizontal table scroll affordances, and organized local review reports under `docs/reviews/`.

## [1.1.0] - 2026-12-15

### Added
- **Unified Blueprint SVG Visual System (`BlueprintIcons`)**: Replaced generic emojis with custom blueprint-grade geometric SVGs across the entire game—10 attribute glyphs, 30 distinct badge silhouettes with tiered Bronze / Silver / Hall of Fame (HoF) geometric frames, 5 Tank Brain strategy icons, streak/honor/ticket icons, and top-down `MiniTankSvg` tokens with a live `DEPLOY.GRID` formation preview board in the Lobby.
- **Combat Juice & Wall-Kiss Ricochet Interpolation**: Added sub-tick bounce events for wall-kissing ricochet rendering, 55ms local hitstop on priority kills, kill-priority camera shake, white damage-trail HP bars, final kill trajectory polylines with bounce-count stamps, metallic hit pings, focus-priority spatial SFX ducking, and distinct silhouettes for Wall Breaker shells and Mini Sentry Turrets.
- **Atomic Respec Draft & Live Strategy Pre-Draft**: Spending a Respec Coupon now enters a local draft mode so you can re-allocate points and preview badges before committing atomically. Eliminated players immediately see a private **Death Recap** and can pre-draft next round's Tank Brain strategy during spectating, plus fast-forward bot-only remainders.
- **Private Round Attribution & Rolling Public Scouting Clues**: Added a viewer-only battle attribution panel (death breakdown + verifiable badge combat output) while strictly preserving hidden-build privacy, alongside rolling 3-round publicly observed opponent clues and dual-rival watch notes.
- **Deterministic Economy Benchmark (`server/src/econBench.ts`)**: Added a 6-player FFA full-match benchmark harness to empirically tune economy pacing and late-game build diversity.

### Changed
- **Economy & Build Diversity Rebalance**:
  - Short-cycle interest: `+1` point per `6` saved points (capped at `+3` at `18` points), replacing `10/+1` (cap `+5`).
  - Tiered attribute point costs: `Lv 1–3` costs `1 pt`, `Lv 4–6` costs `2 pts`, `Lv 7–10` costs `3 pts`.
  - Hall of Fame build identity cap: maximum **`2`** HoF (`Lv 9+`) lines per build, preventing late-game convergence.
  - **Armor Lv 3 (`Blast Liner`)** tuned to `70%` self-damage reduction; **Engineering** gains `+0.8%/pt` composite damage resistance (capped at `8%`, half-pierced by Piercing Sniper).
- **Tactical AI & Anti-Stagnation Upgrade**: Upgraded pathing with turn-penalized path-cost scoring, wall-truncated bullet dodge + 1-bounce lookahead, target hysteresis, and distinct style behaviors (covered bank-shot corners, ≥3-exit intersection turret deployment, ETA capture racing). Added an `8.5s` no-combat poison pull-forward and a guaranteed-final-duel Golden Checkpoint combat buff.
- **Desktop Layout & Flow Polish**: Added continuous `StageTimelineBar` synced to dynamic event schedules, inline docked `GoldPointsMedallion` with zero canvas/card overlap, real-size 4-side non-overlapping `BadgeHoverPopover`, sparse-build radial spokes on `RadarChart10`, and exact FFA `finalRank` sorting.

### Fixed
- Fixed high-refresh-rate particle damping frame-rate dependency (`Math.pow(0.92, dt * 60)`).
- Fixed magnetic-curve visual glow triggering on non-curved shells (now gated by `actuallyCurved`).
- Fixed keyboard shortcuts (`R` / `M` / `1–8`) firing while the Rules modal is open, and queued `R` Ready presses during in-flight build acknowledgements.
- Fixed team mode personal chest attribution, top-half streak round-end SFX, `ricochet_amp` preview tooltip text, and `.radar-svg` media-query ordering.

## [1.0.0] - 2026-12-14

### Added
- **10-Dimension Build System & 30 Badges**: Firepower, Ballistics, Fire Rate, Mobility, Armor, Tactics, Precision, EMP, Engineering, and Sustain, unlocking Bronze (`3`), Silver (`6`), and Hall of Fame (`9`) badges with dynamic NBA 2K-style archetype titles.
- **5-Axis Tank Brain Strategy**: Primary Goal, Engage Stance, Target Priority, Low-HP Reaction, and Team Synergy driving Utility AI + A* pathfinding + multi-bounce raycast prediction.
- **Auto-Battler Economy & Elimination**: Commander `100` HP elimination system, `12` opening points, `+1` interest per `10` saved points (up to `+5`), win/loss streaks, MVP/SVP bonuses, secret prep phase, and Respec Coupons.
- **20 Verified Maze Maps & Dynamic Arena Events**: Deterministic DFS + loop-carved mazes (`12×8` to `15×9`) with normal/golden checkpoints, respec chests, destructible walls, and shrinking poison zone.
- **Multiplayer & AI Opponents**: 2–8 player Free-For-All (FFA) and 2–4 team modes, one-click invite links, 10 AI personas across 4 difficulty tiers (`Rookie`, `Pro`, `All-Star`, `Hall of Fame`).
- **Dual Backend Architecture**: Local/LAN Node.js (`Express` + `ws`) server and edge deployment via Cloudflare Workers + Durable Objects (`TankRoomDO` with SQLite storage).
- **Tactical Blueprint UI & Audio**: React 19 + HTML5 Canvas 2D arena, 10-axis radar chart, interactive badge hover popovers, stage timeline bar, and procedural Web Audio SFX.

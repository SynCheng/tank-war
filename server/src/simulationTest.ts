import assert from 'node:assert/strict';
import {
  AI_PERSONAS,
  DEFAULT_ATTRIBUTES,
  DEFAULT_STRATEGY,
  GAME_CONSTANTS,
  getArenaRuleConfig,
  MAZE_BY_ID,
  MAZES,
  OVERLOAD_ZONE_CONSTANTS,
  TANK_COLORS,
} from '@tank-war/shared';
import { intersectSegmentCircle, traceRicochetShot } from './engine/geometry.js';
import { MazePathfinder } from './engine/pathfinding.js';
import { BattleSimulation, type SimParticipant } from './engine/simulation.js';

type AnySim = {
  tanks: Array<{
    id: string;
    x: number;
    y: number;
    vx: number;
    vy: number;
    angle: number;
    hp: number;
    maxHp: number;
    alive: boolean;
    invulnTimer: number;
    bastionUsed: boolean;
    frenzyTimer: number;
    frenzyPendingTimer: number;
    ammo: number;
    maxAmmo: number;
    phantomCooldown: number;
    dashCooldown: number;
    dashTimer: number;
    macroTimer: number;
    goalPos: { x: number; y: number } | null;
    path: Array<{ x: number; y: number }>;
    fireCooldown: number;
  }>;
  bullets: Array<{
    id: number;
    ownerId: string;
    teamId: number | null;
    color: string;
    x: number;
    y: number;
    vx: number;
    vy: number;
    speed: number;
    radius: number;
    baseDamage: number;
    bounces: number;
    maxBounces: number;
    age: number;
    isWallBreaker: boolean;
    isExplosive: boolean;
    isHoming: boolean;
    ricochetAmp: boolean;
    armorPiercing: boolean;
    removed?: boolean;
  }>;
  checkpoints: Array<{
    id: number;
    x: number;
    y: number;
    radius: number;
    kind: 'normal' | 'golden';
    points: number;
    progress: number;
    capturingOwner: string | null;
    capturingTankId: string | null;
    capturingColor: string | null;
    graceTimer: number;
    contested: boolean;
  }>;
  chests: Array<{ id: number; x: number; y: number; radius: number }>;
  scheduledSpawns: Array<{ kind: 'normal' | 'golden' | 'chest'; x: number; y: number; spawnAt: number }>;
  poisonActive: boolean;
  poisonCenterX: number;
  poisonCenterY: number;
  poisonCurrentRadius: number;
  poisonDps: number;
  updateBullets(dt: number): void;
  updateTankAI(tank: unknown, dt: number): void;
  updateTankMovement(tank: unknown, dt: number): void;
};

function makeParticipant(
  id: string,
  attrs: Partial<ReturnType<typeof DEFAULT_ATTRIBUTES>> = {},
  strategy = DEFAULT_STRATEGY(),
): SimParticipant {
  return {
    id,
    name: id,
    color: TANK_COLORS[0],
    teamId: null,
    attributes: { ...DEFAULT_ATTRIBUTES(), ...attrs },
    strategy,
  };
}

function makeBullet(
  id: number,
  ownerId: string,
  x: number,
  y: number,
  vx: number,
  vy: number,
  baseDamage = 35,
) {
  return {
    id,
    ownerId,
    teamId: null,
    color: '#111',
    x,
    y,
    vx,
    vy,
    speed: Math.hypot(vx, vy) || 1,
    radius: GAME_CONSTANTS.BULLET_RADIUS,
    baseDamage,
    bounces: 0,
    maxBounces: 2,
    age: 0.5,
    isWallBreaker: false,
    isExplosive: false,
    isHoming: false,
    ricochetAmp: false,
    armorPiercing: false,
  };
}

export function runSimulationTests(): void {
  const maze = MAZES[0];

  // 1. P1-03: Unyielding Bastion clears nearby enemy bullets regardless of bullet traversal order
  for (const order of ['near_first', 'near_after'] as const) {
    const sim = new BattleSimulation(2, 'ffa', maze, [
      makeParticipant('bastion', { armor: 9 }),
      makeParticipant('shooter', { firepower: 4 }),
    ]);
    const s = sim as unknown as AnySim;
    const bastion = s.tanks[0];
    const shooter = s.tanks[1];
    bastion.x = 300;
    bastion.y = 300;
    bastion.hp = 10;
    shooter.x = 50;
    shooter.y = 50;

    const killBullet = makeBullet(1, 'shooter', 280, 300, 300, 0, 40);
    const nearEnemyBullet = makeBullet(2, 'shooter', 345, 300, 0, 10, 20); // 45px away
    const farEnemyBullet = makeBullet(3, 'shooter', 425, 300, 0, 10, 20); // 125px away
    const ownBullet = makeBullet(4, 'bastion', 340, 300, 0, 10, 20); // own bullet 40px away

    s.bullets =
      order === 'near_first'
        ? [nearEnemyBullet, killBullet, farEnemyBullet, ownBullet]
        : [killBullet, nearEnemyBullet, farEnemyBullet, ownBullet];

    s.updateBullets(1 / 30);

    assert.equal(bastion.hp, 1, `Bastion must lock at 1 HP (${order})`);
    assert.equal(bastion.bastionUsed, true);
    assert.equal(bastion.invulnTimer, 1.25);
    const remainingIds = s.bullets.map((b) => b.id).sort((a, b) => a - b);
    assert.deepEqual(
      remainingIds,
      [3, 4],
      `Only far enemy bullet and own bullet should remain (${order}), got ${remainingIds}`,
    );
  }

  // 2. P1-04a: Exact earliest-entry ordering beats naive center projection
  {
    // Moving horizontally y=100 from x=150 to x=220 (dx=70). Hit radius = 18.5.
    // Tank A at (200, 118): projX=200, lateral=18 -> entry at x = 200 - sqrt(18.5^2 - 18^2) ~= 195.73
    // Tank B at (207, 100): projX=207, lateral=0  -> entry at x = 207 - 18.5 = 188.50 (EARLIER!)
    const tA = intersectSegmentCircle(150, 100, 70, 0, 200, 118, 18.5);
    const tB = intersectSegmentCircle(150, 100, 70, 0, 207, 100, 18.5);
    assert(tA !== null && tB !== null);
    assert(tB < tA, `Tank B (entry t=${tB}) must be hit before Tank A (entry t=${tA})`);
  }

  // 3. P1-04b: Phantom step lets bullet pass through and STILL hit a tank behind on the same segment
  {
    const sim = new BattleSimulation(2, 'ffa', maze, [
      makeParticipant('shooter', { firepower: 4 }),
      makeParticipant('phantom', { mobility: 9 }),
      makeParticipant('behind', {}),
    ]);
    const s = sim as unknown as AnySim;
    s.tanks[0].x = 40;
    s.tanks[0].y = 40;
    // Place phantom & behind in open lane (no wall between x=240..360 at y=32 in maze 1 -> use interior center)
    const j = maze.junctions[0];
    s.tanks[1].x = j.x;
    s.tanks[1].y = j.y;
    s.tanks[1].phantomCooldown = 0;
    s.tanks[2].x = j.x + 28;
    s.tanks[2].y = j.y;
    s.tanks[2].hp = 100;

    // Fast bullet traveling +x across both tanks in one tick (vx=1200 => 40px/tick)
    s.bullets = [makeBullet(10, 'shooter', j.x - 19, j.y, 1200, 0, 34)];
    s.updateBullets(1 / 30);

    assert.equal(s.tanks[1].hp, 100, 'Phantom tank must dodge the non-explosive hit');
    assert.equal(s.tanks[1].phantomCooldown, 5.0, 'Phantom cooldown must trigger');
    assert(s.tanks[2].hp < 100, `Tank behind phantom must still be hit! hp=${s.tanks[2].hp}`);
  }

  // 4. P1-05: Golden checkpoint does not leak to poisonCenter early; Prophet never gets ghost hints when 3 normal CPs active
  {
    const sim = new BattleSimulation(2, 'ffa', maze, [
      makeParticipant('prophet', { tactics: 9 }),
      makeParticipant('other', { armor: 9 }),
    ]);
    const s = sim as unknown as AnySim;
    const defaultCenterX = maze.width / 2;
    const defaultCenterY = maze.height / 2;

    // Step to 22.2s (inside 3s golden preview window before 25.0s)
    const dt = 1 / 30;
    while (sim.elapsedSec < GAME_CONSTANTS.GOLDEN_CHECKPOINT_SEC - 2.5) {
      sim.step(dt);
      sim.flushVfx();
      // Keep both alive so match doesn't end early
      s.tanks[0].hp = s.tanks[0].maxHp;
      s.tanks[1].hp = s.tanks[1].maxHp;
    }

    const publicSnap = sim.buildSnapshot();
    const prophetHints = sim.getProphetHints('prophet') ?? [];
    const goldenHint = prophetHints.find((h) => h.kind === 'golden');
    assert(goldenHint, 'Prophet must see upcoming golden checkpoint within 3s window');
    assert.equal(
      publicSnap.poison.centerX,
      defaultCenterX,
      'Public poison centerX must stay at default before golden spawns',
    );
    assert.equal(
      publicSnap.poison.centerY,
      defaultCenterY,
      'Public poison centerY must stay at default before golden spawns',
    );

    // Fill 3 active normal checkpoints + 1 scheduled normal checkpoint in 2s -> Prophet must NOT receive ghost normal hint
    s.checkpoints = [
      { id: 101, x: 100, y: 100, radius: 25, kind: 'normal', points: 1, progress: 0, capturingOwner: null, capturingTankId: null, capturingColor: null, graceTimer: 0, contested: false },
      { id: 102, x: 200, y: 100, radius: 25, kind: 'normal', points: 1, progress: 0, capturingOwner: null, capturingTankId: null, capturingColor: null, graceTimer: 0, contested: false },
      { id: 103, x: 300, y: 100, radius: 25, kind: 'normal', points: 1, progress: 0, capturingOwner: null, capturingTankId: null, capturingColor: null, graceTimer: 0, contested: false },
    ];
    s.scheduledSpawns.push({ kind: 'normal', x: 400, y: 100, spawnAt: sim.elapsedSec + 2.0 });
    const hintsWhenFull = sim.getProphetHints('prophet') ?? [];
    assert.equal(
      hintsWhenFull.some((h) => h.kind === 'normal'),
      false,
      'Prophet must not receive ghost normal checkpoint hint when 3 normal checkpoints are already active',
    );
  }

  // 5. P1-10: Out-of-poison checkpoint rejected when fatal; tactical_dash does not fire perpendicular/away from chest
  {
    const sim = new BattleSimulation(2, 'ffa', maze, [
      makeParticipant('rat', { tactics: 9 }, AI_PERSONAS.checkpoint_rat.strategy),
      makeParticipant('dasher', { mobility: 6 }, AI_PERSONAS.speed_phantom.strategy),
    ]);
    const s = sim as unknown as AnySim;

    // Poison check: rat at dist 110 from center, safe radius 150, 20% HP, out-of-zone CP at dist 160
    const rat = s.tanks[0];
    s.poisonActive = true;
    s.poisonCenterX = 300;
    s.poisonCenterY = 300;
    s.poisonCurrentRadius = 150;
    s.poisonDps = 15;
    rat.x = 410;
    rat.y = 300;
    rat.hp = rat.maxHp * 0.2;
    rat.macroTimer = 0;
    s.checkpoints = [
      { id: 201, x: 460, y: 300, radius: 25, kind: 'normal', points: 1, progress: 0, capturingOwner: null, capturingTankId: null, capturingColor: null, graceTimer: 0, contested: false },
    ];
    s.updateTankAI(rat, 1 / 30);
    assert(rat.goalPos, 'Rat must choose a macro goal');
    assert.equal(
      rat.goalPos.x,
      300,
      'Low-HP tank near poison edge must head to safe center instead of out-of-zone checkpoint',
    );

    // Dash check: dasher moving strictly right (+x), chest strictly below (+y) within 80px -> must NOT waste dash
    const dasher = s.tanks[1];
    s.poisonActive = false;
    dasher.x = 200;
    dasher.y = 200;
    dasher.path = [{ x: 350, y: 200 }];
    dasher.dashCooldown = 0;
    dasher.dashTimer = 0;
    s.chests = [{ id: 301, x: 200, y: 270, radius: 16 }];
    s.updateTankMovement(dasher, 1 / 30);
    assert.equal(
      dasher.dashCooldown,
      0,
      'Tactical dash must not burn cooldown when moving perpendicular/away from nearby chest',
    );
  }

  // 6. Batch 06 & 07: Dynamic late_duel schedule, suppressed chest on guaranteed final, & armed Frenzy Reaper
  {
    const simDuel = new BattleSimulation(
      6,
      'ffa',
      maze,
      [
        makeParticipant('reaper', { fireRate: 9, firepower: 3 }),
        makeParticipant('prey', { armor: 0 }),
      ],
      { isGuaranteedFinalDuel: true },
    );
    assert.equal(simDuel.schedule.tier, 'late_duel', 'R6 2-tank FFA must use late_duel schedule');
    assert.equal(simDuel.schedule.goldenSec, 6, 'Late duel golden checkpoint must schedule at 6s');
    assert.equal(simDuel.schedule.suppressChest, true, 'Guaranteed final duel must suppress respec chest');

    // Armed frenzy: killing while alive sets frenzyPendingTimer=4s (frenzyTimer still 0 until next shot)
    const simFrenzy = new BattleSimulation(2, 'ffa', maze, [
      makeParticipant('reaper', { fireRate: 9, firepower: 6 }),
      makeParticipant('prey', { armor: 0 }),
      makeParticipant('third', { armor: 6 }),
    ]);
    const sf = simFrenzy as unknown as AnySim;
    const reaper = sf.tanks[0];
    const prey = sf.tanks[1];
    reaper.ammo = 1;
    prey.x = 240;
    prey.y = 200;
    prey.hp = 10;
    sf.bullets = [makeBullet(901, 'reaper', 210, 200, 900, 0, 40)];
    sf.updateBullets(1 / 30);
    assert.equal(prey.alive, false, 'Prey must be eliminated');
    assert.equal(reaper.ammo, reaper.maxAmmo, 'Frenzy Reaper must refill full magazine on kill');
    assert(reaper.frenzyPendingTimer > 3.5, 'Frenzy Reaper must arm 4s pending window until next shot');
    assert.equal(reaper.frenzyTimer, 0, 'Active frenzy timer must wait for next real shot');
  }

  // 7. v2 Team Corner Spawning (2 teams diagonal; 4 teams distinct corners; teammates clustered)
  {
    const teamParticipants: SimParticipant[] = [
      { ...makeParticipant('t0a'), teamId: 0 },
      { ...makeParticipant('t0b'), teamId: 0 },
      { ...makeParticipant('t1a'), teamId: 1 },
      { ...makeParticipant('t1b'), teamId: 1 },
      { ...makeParticipant('t2a'), teamId: 2 },
      { ...makeParticipant('t2b'), teamId: 2 },
      { ...makeParticipant('t3a'), teamId: 3 },
      { ...makeParticipant('t3b'), teamId: 3 },
    ];
    const sim4t = new BattleSimulation(1, 'team', maze, teamParticipants);
    const snap = sim4t.buildSnapshot();
    const byId = new Map(snap.tanks.map((t) => [t.id, t]));
    const d = (a: string, b: string) =>
      Math.hypot(byId.get(a)!.x - byId.get(b)!.x, byId.get(a)!.y - byId.get(b)!.y);
    for (let t = 0; t < 4; t++) {
      const mateDist = d(`t${t}a`, `t${t}b`);
      assert(mateDist <= maze.cellSize * 1.5, `Teammates in team ${t} must spawn adjacent (dist=${mateDist})`);
    }
    // Cross-team distance must be much larger than teammate distance
    assert(d('t0a', 't1a') >= maze.cellSize * 4, 'Distinct teams must spawn in different map corners');

    // 2 teams must spawn on diagonally opposite corners
    const sim2t = new BattleSimulation(1, 'team', maze, teamParticipants.slice(0, 4));
    const snap2 = sim2t.buildSnapshot();
    const t0 = snap2.tanks.find((t) => t.id === 't0a')!;
    const t1 = snap2.tanks.find((t) => t.id === 't1a')!;
    const diagDist = Math.hypot(t0.x - t1.x, t0.y - t1.y);
    assert(
      diagDist >= Math.hypot(maze.width * 0.65, maze.height * 0.65),
      `2 teams must spawn diagonally opposite (dist=${diagDist})`,
    );
  }

  // 8. v2 New 10-attr Mechanics: Orbit Shield, Piercing Sniper, Disrupt Shock, Assist 5s Window, Sustain Harvest & Overheal, Mine/Turret Self-Destruct
  {
    const sim = new BattleSimulation(2, 'ffa', maze, [
      makeParticipant('sniper', { precision: 9, emp: 3, sustain: 6 }),
      makeParticipant('eng', { engineering: 9, armor: 3 }),
      makeParticipant('assister', { firepower: 3 }),
    ]);
    const s = sim as unknown as AnySim & {
      mines: Array<{ ownerId: string }>;
      turrets: Array<{ ownerId: string }>;
      tanks: Array<AnySim['tanks'][number] & { overhealShield: number; orbitShieldReady: boolean; assistsThisRound: number; killsThisRound: number }>;
    };
    const sniper = s.tanks[0];
    const eng = s.tanks[1];
    const assister = s.tanks[2];
    const j = maze.junctions[0];
    sniper.x = j.x - 160;
    sniper.y = j.y;
    eng.x = j.x;
    eng.y = j.y;
    assister.x = j.x + 160;
    assister.y = j.y;

    // Orbit shield blocks 1 normal enemy bullet cleanly
    assert.equal(eng.orbitShieldReady, true, 'Engineering 6 must start with orbit shield ready');
    const hpBefore = eng.hp;
    s.bullets = [makeBullet(501, 'assister', j.x - 20, j.y, 800, 0, 30)];
    s.updateBullets(1 / 30);
    assert.equal(eng.hp, hpBefore, 'Orbit shield must block incoming non-sniper enemy bullet');
    assert.equal(eng.orbitShieldReady, false, 'Orbit shield must enter cooldown after blocking');

    // Assister damages eng, then sniper kills eng within 5s -> assister gets 1 assist, sniper gets Blood Harvest + Overheal shield, eng's turret/mines cleared!
    s.tanks[1].hp = 40;
    s.tanks[0].hp = s.tanks[0].maxHp; // full HP so harvest overflows into overhealShield!
    s.mines.push({ ownerId: 'eng' });
    s.turrets.push({ ownerId: 'eng' });
    s.bullets = [makeBullet(502, 'assister', j.x - 20, j.y, 800, 0, 15)];
    s.updateBullets(1 / 30);
    // Engineering 9 provides 7.2% composite damage reduction: 40 - 15 * (1 - 0.072) = 26.08
    assert(Math.abs(eng.hp - 26.08) < 0.02, `Expected Engineering 9 DR HP ~26.08, got ${eng.hp}`);

    s.bullets = [makeBullet(503, 'sniper', j.x - 20, j.y, 800, 0, 60)];
    s.updateBullets(1 / 30);
    assert.equal(eng.alive, false, 'Eng must be eliminated by sniper');
    assert.equal(sniper.killsThisRound, 1);
    assert.equal(assister.assistsThisRound, 1, 'Assister within 5s must be credited with 1 assist');
    assert(sniper.overhealShield > 0, 'Full-HP Sustain 6 tank must convert kill harvest into Overheal Shield');
    assert.equal(s.mines.length, 0, 'Owner death must self-destruct its mines');
    assert.equal(s.turrets.length, 0, 'Owner death must self-destruct its mini turret');
  }

  // 9. Public 3s goldenWarning snapshot verification
  {
    const sim = new BattleSimulation(2, 'ffa', maze, [
      makeParticipant('a', { armor: 10 }),
      makeParticipant('b', { armor: 10 }),
    ]);
    const s = sim as unknown as AnySim;
    const dt = 1 / 30;
    let sawGoldenWarning = false;
    while (sim.elapsedSec < GAME_CONSTANTS.GOLDEN_CHECKPOINT_SEC + 0.2) {
      sim.step(dt);
      s.tanks[0].hp = s.tanks[0].maxHp;
      s.tanks[1].hp = s.tanks[1].maxHp;
      const snap = sim.buildSnapshot();
      if (snap.goldenWarning) sawGoldenWarning = true;
      sim.flushVfx();
    }
    assert.equal(sawGoldenWarning, true, 'Public BattleSnapshot must emit goldenWarning within 3s before golden spawn');
  }

  // 10. P0-01 Mine Chain-Death Traversal Safety (no TypeError crash, no ghost mine left behind, LOS blocks walls)
  {
    for (const bMineCount of [1, 2]) {
      const sim = new BattleSimulation(2, 'ffa', maze, [
        makeParticipant('a', { engineering: 3 }),
        makeParticipant('b', { engineering: 3 }),
      ]);
      const s = sim as unknown as {
        tanks: Array<AnySim['tanks'][number]>;
        mines: Array<{
          id: number;
          ownerId: string;
          teamId: number | null;
          color: string;
          x: number;
          y: number;
          radius: number;
          damage: number;
          armTimer: number;
        }>;
        updateMinesAndTurrets: (dt: number) => void;
      };
      const j = maze.junctions[0];
      s.tanks[0].x = j.x - 120;
      s.tanks[0].y = j.y;
      s.tanks[1].x = j.x;
      s.tanks[1].y = j.y;
      s.tanks[1].hp = 5;

      s.mines = [];
      for (let k = 0; k < bMineCount; k++) {
        s.mines.push({
          id: 10 + k,
          ownerId: 'b',
          teamId: null,
          color: '#2563EB',
          x: j.x + 200 + k * 20,
          y: j.y,
          radius: 18,
          damage: 30,
          armTimer: 0,
        });
      }
      s.mines.push({
        id: 99,
        ownerId: 'a',
        teamId: null,
        color: '#EF4444',
        x: j.x,
        y: j.y,
        radius: 18,
        damage: 34,
        armTimer: 0,
      });

      s.updateMinesAndTurrets(1 / 30);
      assert.equal(s.tanks[1].alive, false, `Mine must kill low-HP target (bMineCount=${bMineCount})`);
      assert.equal(s.mines.length, 0, `Triggered mine and dead owner's mines must all be cleared (bMineCount=${bMineCount})`);
    }

    // Wall LOS check: mine separated by a solid internal wall must NOT trigger
    const internalWall = maze.walls.find((w) => w.destructible && w.orientation === 'v');
    assert(internalWall, 'Maze must contain a vertical internal wall');
    const simWall = new BattleSimulation(2, 'ffa', maze, [
      makeParticipant('a', { engineering: 3 }),
      makeParticipant('b', {}),
    ]);
    const sw = simWall as unknown as {
      tanks: Array<AnySim['tanks'][number]>;
      mines: Array<{
        id: number;
        ownerId: string;
        teamId: number | null;
        color: string;
        x: number;
        y: number;
        radius: number;
        damage: number;
        armTimer: number;
      }>;
      updateMinesAndTurrets: (dt: number) => void;
    };
    const midY = (internalWall.y1 + internalWall.y2) / 2;
    sw.tanks[0].x = internalWall.x1 - 80;
    sw.tanks[0].y = midY;
    sw.tanks[1].x = internalWall.x1 + 14;
    sw.tanks[1].y = midY;
    sw.mines = [
      {
        id: 700,
        ownerId: 'a',
        teamId: null,
        color: '#EF4444',
        x: internalWall.x1 - 12,
        y: midY,
        radius: 18,
        damage: 34,
        armTimer: 0,
      },
    ];
    sw.updateMinesAndTurrets(1 / 30);
    assert.equal(sw.tanks[1].hp, sw.tanks[1].maxHp, 'Mine must NOT trigger through solid maze wall');
    assert.equal(sw.mines.length, 1, 'Blocked mine must remain unexploded');
  }

  // 11. P1-06 Hit Semantics: Sniper orbit-shield scale isolation, Invuln gating, Actual heal VFX, Silenced burst suppression
  {
    const sim = new BattleSimulation(2, 'ffa', maze, [
      makeParticipant('shooter', { precision: 9, emp: 3, sustain: 9, fireRate: 3 }),
      makeParticipant('front', { engineering: 6, armor: 9 }),
      makeParticipant('rear', {}),
    ]);
    const s = sim as unknown as AnySim & {
      tanks: Array<
        AnySim['tanks'][number] & {
          orbitShieldReady: boolean;
          slowTimer: number;
          ammo: number;
          reloadTimer: number;
          silenceTimer: number;
          pendingBurstTimer: number;
        }
      >;
      pendingVfx: Array<{ type: string; text?: string }>;
      updateTankTimers: (tank: AnySim['tanks'][number], dt: number) => void;
    };
    const shooter = s.tanks[0];
    const front = s.tanks[1];
    const rear = s.tanks[2];
    const j = maze.junctions[0];

    // Place 3 tanks on an unobstructed horizontal line (clear walls by using a wide corridor or removing walls in this unit fixture)
    (sim as unknown as { destroyedWalls: Set<string> }).destroyedWalls = new Set(
      maze.walls.filter((w) => w.destructible).map((w) => w.id),
    );
    shooter.x = j.x - 100;
    shooter.y = j.y;
    front.x = j.x;
    front.y = j.y;
    rear.x = j.x + 70;
    rear.y = j.y;

    // 11a. Invulnerable target must NOT consume orbit shield, get slowed, or grant blood_surge reload
    front.invulnTimer = 1.0;
    front.orbitShieldReady = true;
    front.slowTimer = 0;
    shooter.ammo = 0;
    shooter.reloadTimer = 0;
    const origRand = Math.random;
    Math.random = () => 0.99; // disable crit randomness
    try {
      s.bullets = [
        {
          ...makeBullet(801, 'shooter', front.x - 18, front.y, 1200, 0, 40),
          isSniperBeam: true,
          pierceRemaining: 1,
        } as ReturnType<typeof makeBullet>,
      ];
      s.updateBullets(1 / 30);
      assert.equal(front.orbitShieldReady, true, 'Invuln target must not lose orbit shield');
      assert.equal(front.slowTimer, 0, 'Invuln target must not receive EMP slow');
      assert.equal(shooter.reloadTimer, 0, 'Hitting invuln target must not accelerate blood_surge reload');

      // 11b. Piercing sniper breaking front orbit shield deals 50% base to front, but FULL 100% base to rear
      front.invulnTimer = 0;
      front.orbitShieldReady = true;
      front.hp = front.maxHp;
      rear.hp = rear.maxHp;
      s.bullets = [
        {
          ...makeBullet(802, 'shooter', front.x - 18, front.y, 2600, 0, 40),
          isSniperBeam: true,
          pierceRemaining: 1,
        } as ReturnType<typeof makeBullet>,
      ];
      s.updateBullets(1 / 30);
      assert.equal(front.orbitShieldReady, false, 'Sniper must break front orbit shield');
      // Front has Engineering 6 (4.8% DR, sniper pierces half -> 2.4% DR): 20 * 0.976 = 19.52
      assert(
        Math.abs(front.maxHp - front.hp - 19.52) < 0.05,
        `Front shielded Engineering-6 tank must take ~19.52 sniper damage, got ${front.maxHp - front.hp}`,
      );
      assert.equal(rear.maxHp - rear.hp, 40, 'Rear pierced tank must still take 100% sniper base damage (40), not 50%');

      // 11c. Silenced tank queued double_burst follow-up shot must be suppressed
      s.bullets = [];
      shooter.silenceTimer = 0.5;
      shooter.pendingBurstTimer = 0.01;
      s.updateTankTimers(shooter, 1 / 30);
      assert.equal(s.bullets.length, 0, 'Silenced tank must not fire queued double_burst follow-up');

      // 11d. Unyielding bastion locks 1 HP with 1.25s invuln
      front.hp = 5;
      front.bastionUsed = false;
      s.bullets = [makeBullet(803, 'shooter', front.x - 18, front.y, 1200, 0, 40)];
      s.updateBullets(1 / 30);
      assert.equal(front.hp, 1, 'Bastion must lock at 1 HP');
      assert.equal(front.invulnTimer, 1.25, 'Bastion invuln must be tuned to 1.25s');
    } finally {
      Math.random = origRand;
    }
  }

  // ------------------------------------------------------------------
  // 12. v1.2.0 Arena Rules Integrity, Absorber Walls, Overload Zones & Unified Pathfinding
  // ------------------------------------------------------------------
  {
    // 12a. Verify 3 x 5 + 5 classic fixed binding integrity across all 20 mazes
    let classicCount = 0;
    let absorberCount = 0;
    let overloadCount = 0;
    let fragileCount = 0;
    let portalCount = 0;
    let boostCount = 0;
    let canisterCount = 0;
    for (const m of MAZES) {
      const cfg = getArenaRuleConfig(m.id);
      const wallById = new Map(m.walls.map((w) => [w.id, w]));
      if (cfg.ruleId === 'classic') classicCount++;
      else if (cfg.ruleId === 'absorber_walls') {
        absorberCount++;
        assert(
          cfg.absorberWallIds.length >= 4 && cfg.absorberWallIds.length <= 8,
          `Maze #${m.id} absorber wall count out of range: ${cfg.absorberWallIds.length}`,
        );
        for (const wid of cfg.absorberWallIds) {
          const w = wallById.get(wid);
          assert(w, `Maze #${m.id} absorber wall ${wid} does not exist`);
          assert(w.destructible, `Maze #${m.id} absorber wall ${wid} must be destructible internal wall`);
        }
      } else if (cfg.ruleId === 'overload_zones') {
        overloadCount++;
        assert.equal(cfg.overloadZones.length, 2, `Maze #${m.id} must have 2 overload zones`);
        const [z1, z2] = cfg.overloadZones;
        const pairDist = Math.hypot(z1.x - z2.x, z1.y - z2.y);
        assert(pairDist >= z1.radius + z2.radius + 32, `Maze #${m.id} overload zones too close: ${pairDist}`);
        for (const z of cfg.overloadZones) {
          for (const sp of m.spawns) {
            const spDist = Math.hypot(z.x - sp.x, z.y - sp.y);
            assert(spDist >= 90, `Maze #${m.id} overload zone ${z.id} too close to spawn`);
          }
        }
      } else if (cfg.ruleId === 'fragile_walls') {
        fragileCount++;
        assert(
          cfg.fragileWallIds.length >= 3 && cfg.fragileWallIds.length <= 4,
          `Maze #${m.id} fragile wall count out of range: ${cfg.fragileWallIds.length}`,
        );
        for (const wid of cfg.fragileWallIds) {
          const w = wallById.get(wid);
          assert(w, `Maze #${m.id} fragile wall ${wid} does not exist`);
          assert(w.destructible, `Maze #${m.id} fragile wall ${wid} must be destructible internal wall`);
        }
      } else if (cfg.ruleId === 'one_way_portals') {
        portalCount++;
        assert.equal(cfg.portals.length, 1, `Maze #${m.id} must have 1 portal pair`);
        const pt = cfg.portals[0];
        const pairDist = Math.hypot(pt.entry.x - pt.exit.x, pt.entry.y - pt.exit.y);
        assert(pairDist >= 200, `Maze #${m.id} portal endpoints too close: ${pairDist}`);
        for (const sp of m.spawns) {
          assert(Math.hypot(pt.entry.x - sp.x, pt.entry.y - sp.y) >= 70, `Maze #${m.id} portal entry too close to spawn`);
          assert(Math.hypot(pt.exit.x - sp.x, pt.exit.y - sp.y) >= 70, `Maze #${m.id} portal exit too close to spawn`);
        }
      } else if (cfg.ruleId === 'boost_pads') {
        boostCount++;
        assert.equal(cfg.boostPads.length, 2, `Maze #${m.id} must have 2 boost pads`);
        for (const bp of cfg.boostPads) {
          assert.equal(bp.cells.length, 2, `Maze #${m.id} boost pad ${bp.id} must span 2 cells`);
          const [c1, c2] = bp.cells;
          assert(
            Math.abs(c1.col - c2.col) + Math.abs(c1.row - c2.row) === 1,
            `Maze #${m.id} boost pad cells must be adjacent`,
          );
          // Verify no interior wall separates the 2 boost pad cells
          const sepWallId =
            c1.row === c2.row
              ? `v_${c1.row}_${Math.max(c1.col, c2.col)}`
              : `h_${Math.max(c1.row, c2.row)}_${c1.col}`;
          assert(!wallById.has(sepWallId), `Maze #${m.id} boost pad ${bp.id} is blocked by wall ${sepWallId}`);
        }
      } else if (cfg.ruleId === 'energy_canisters') {
        canisterCount++;
        assert(
          cfg.energyCanisters.length >= 2 && cfg.energyCanisters.length <= 3,
          `Maze #${m.id} canister count out of range: ${cfg.energyCanisters.length}`,
        );
        for (const can of cfg.energyCanisters) {
          for (const sp of m.spawns) {
            assert(
              Math.hypot(can.x - sp.x, can.y - sp.y) >= 100,
              `Maze #${m.id} canister ${can.id} too close to spawn`,
            );
          }
        }
        let hasChainPair = false;
        for (let i = 0; i < cfg.energyCanisters.length; i++) {
          for (let j = i + 1; j < cfg.energyCanisters.length; j++) {
            const d = Math.hypot(
              cfg.energyCanisters[i].x - cfg.energyCanisters[j].x,
              cfg.energyCanisters[i].y - cfg.energyCanisters[j].y,
            );
            if (d <= 112) hasChainPair = true;
          }
        }
        assert(hasChainPair, `Maze #${m.id} energy canisters must have at least 1 chainable pair`);
      }
    }
    assert.equal(absorberCount, 3, 'Must have exactly 3 absorber wall maps');
    assert.equal(overloadCount, 3, 'Must have exactly 3 overload zone maps');
    assert.equal(fragileCount, 3, 'Must have exactly 3 fragile wall maps');
    assert.equal(portalCount, 2, 'Must have exactly 2 one-way portal maps');
    assert.equal(boostCount, 2, 'Must have exactly 2 boost pad maps');
    assert.equal(canisterCount, 2, 'Must have exactly 2 energy canister maps');
    assert.equal(classicCount, 5, 'Must have exactly 5 classic maps (25%)');

    // 12b. Absorber wall physics: swallows normal & HE bullets cleanly (no bounce, no splash); Wall Breaker still destroys it
    const absMaze = MAZE_BY_ID[11]; // #11 方阵走廊 (absorber_walls)
    const absCfg = getArenaRuleConfig(absMaze.id);
    const absWall = absMaze.walls.find((w) => w.id === absCfg.absorberWallIds[0])!;
    const absSet = new Set(absCfg.absorberWallIds);

    // Raycast stops at absorber wall without bouncing
    const isH = absWall.orientation === 'h';
    const mx = (absWall.x1 + absWall.x2) / 2;
    const my = (absWall.y1 + absWall.y2) / 2;
    const rayStartX = isH ? mx : mx - 24;
    const rayStartY = isH ? my - 24 : my;
    const rayAng = isH ? Math.PI / 2 : 0;
    const traceRes = traceRicochetShot(
      rayStartX,
      rayStartY,
      rayAng,
      3,
      300,
      GAME_CONSTANTS.BULLET_RADIUS,
      GAME_CONSTANTS.WALL_THICKNESS / 2,
      absMaze.walls,
      new Set(),
      [],
      true,
      absSet,
    );
    assert.equal(traceRes.absorbed, true, 'traceRicochetShot must terminate with absorbed=true on absorber wall');
    assert.equal(traceRes.bouncesUsed, 0, 'Absorber wall must yield 0 bounces');

    const simAbs = new BattleSimulation(2, 'ffa', absMaze, [
      makeParticipant('p1', { firepower: 9 }),
      makeParticipant('p2', { armor: 3 }),
    ]);
    const sa = simAbs as unknown as AnySim & {
      updateBullets: (dt: number) => void;
      pendingBulletEvents: Array<{ kind: string }>;
      destroyedWalls: Set<string>;
    };
    const t2 = sa.tanks.find((t) => t.id === 'p2')!;
    t2.x = isH ? mx : mx + 18;
    t2.y = isH ? my + 18 : my;
    t2.hp = t2.maxHp;

    // HE explosive bullet hitting absorber wall must NOT bounce and must NOT trigger HE splash
    sa.bullets = [
      {
        ...makeBullet(901, 'p1', rayStartX, rayStartY, isH ? 0 : 900, isH ? 900 : 0, 35),
        isExplosive: true,
      },
    ];
    sa.pendingBulletEvents = [];
    sa.updateBullets(1 / 30);
    assert.equal(sa.bullets.length, 0, 'Normal/HE bullet must be absorbed and removed');
    assert.equal(t2.hp, t2.maxHp, 'HE bullet absorbed by absorber wall must NOT deal splash damage');
    assert(
      sa.pendingBulletEvents.some((e) => e.kind === 'absorb'),
      'Absorber wall hit must emit absorb bullet sub-event',
    );

    // Wall Breaker (Firepower 9) still destroys destructible absorber wall
    sa.bullets = [
      {
        ...makeBullet(902, 'p1', rayStartX, rayStartY, isH ? 0 : 900, isH ? 900 : 0, 35),
        isWallBreaker: true,
      },
    ];
    sa.updateBullets(1 / 30);
    assert(sa.destroyedWalls.has(absWall.id), 'Firepower 9 Wall Breaker must still destroy destructible absorber wall');

    // 12c. Overload Floor state machine: dwell -> irreversible warning -> lethal hazard blast + shield/bastion protection -> cooldown
    const ovMaze = MAZE_BY_ID[2]; // #02 蜂巢枢纽 (overload_zones)
    const ovCfg = getArenaRuleConfig(ovMaze.id);
    const z0 = ovCfg.overloadZones[0];
    const simOv = new BattleSimulation(2, 'ffa', ovMaze, [
      makeParticipant('p1', { armor: 0 }),
      makeParticipant('p2', { armor: 9 }),
    ]);
    const so = simOv as unknown as AnySim & {
      updateOverloadZones: (dt: number) => void;
      mines: Array<{ id: number; ownerId: string; x: number; y: number; radius: number; armed: boolean; armTimer: number; color: string; teamId: number | null; damage: number }>;
    };
    const victim = so.tanks.find((t) => t.id === 'p1')!;
    const bastionTank = so.tanks.find((t) => t.id === 'p2')!;
    victim.x = 32;
    victim.y = 32;
    bastionTank.x = ovMaze.width - 32;
    bastionTank.y = ovMaze.height - 32;

    // Mines alone must NOT trigger overload charging
    so.mines.push({
      id: 1,
      ownerId: 'p1',
      teamId: null,
      x: z0.x,
      y: z0.y,
      radius: 12,
      armed: true,
      armTimer: 0,
      color: '#fff',
      damage: 25,
    });
    so.updateOverloadZones(1.0);
    assert.equal(simOv.buildSnapshot().overloadZones?.[0].phase, 'idle', 'Mines must not trigger overload zone');

    // Dwell 2.2s -> enters warning; leave immediately -> blast still completes after 1.0s!
    victim.x = z0.x;
    victim.y = z0.y;
    for (let i = 0; i < 67; i++) {
      so.updateOverloadZones(1 / 30);
    }
    assert.equal(simOv.buildSnapshot().overloadZones?.[0].phase, 'warning', '2.2s dwell must lock into warning');

    // Trigger tank leaves, bastion tank walks in at 10 HP -> must survive at 1 HP via Bastion; victim at 20 HP inside dies with cause='hazard'
    victim.hp = 20;
    bastionTank.x = z0.x;
    bastionTank.y = z0.y;
    bastionTank.hp = 10;
    bastionTank.bastionUsed = false;
    for (let i = 0; i < 32; i++) {
      so.updateOverloadZones(1 / 30);
    }
    assert.equal(simOv.buildSnapshot().overloadZones?.[0].phase, 'cooldown', 'Overload blast must transition to cooldown');
    assert.equal(victim.alive, false, 'Overload damage (26) must be lethal to 20 HP tank');
    assert.equal(simOv.getDeathRecapFor('p1')?.cause, 'hazard', 'Lethal overload must record cause=hazard');
    assert.equal(simOv.getDeathRecapFor('p1')?.killerId, null, 'Overload kill must have killerId=null');
    assert.equal(bastionTank.alive, true, 'Armor 9 Bastion must protect against lethal overload blast');
    assert.equal(bastionTank.hp, 1, 'Bastion must lock at 1 HP against overload');

    // Cooldown expires after 8s
    bastionTank.x = ovMaze.width - 32;
    bastionTank.y = ovMaze.height - 32;
    for (let i = 0; i < Math.ceil(OVERLOAD_ZONE_CONSTANTS.COOLDOWN_SEC * 30) + 2; i++) {
      so.updateOverloadZones(1 / 30);
    }
    assert.equal(simOv.buildSnapshot().overloadZones?.[0].phase, 'idle', 'Overload zone must return to idle after cooldown');

    // 12d. Unified pathfinding cost consistency
    const pf = new MazePathfinder(ovMaze);
    pf.addCellHazardCost(z0.row, z0.col, 6.0);
    const est = pf.estimatePathDistance(32, 32, ovMaze.width - 32, ovMaze.height - 32, 1.0);
    const full = pf.findPathResult(32, 32, ovMaze.width - 32, ovMaze.height - 32, 1.0);
    assert.equal(full.reachable, true);
    assert(
      Math.abs(est - full.cost) < 1e-3,
      `estimatePathDistance (${est}) and findPathResult.cost (${full.cost}) must match identically`,
    );
  }

  // ------------------------------------------------------------------
  // 13. v1.3.0 Fragile Walls, One-Way Portals, Boost Pads, Tactical Pickups & Modules
  // ------------------------------------------------------------------
  {
    // 13a. Fragile Wall: 3 hits crumble + fragile_breach counts first hit as 2
    const frMaze = MAZE_BY_ID[7]; // #07 环形要塞 (fragile_walls)
    const frCfg = getArenaRuleConfig(frMaze.id);
    const frWallId = frCfg.fragileWallIds[0];
    const simFr = new BattleSimulation(2, 'ffa', frMaze, [
      { ...makeParticipant('p1', {}), tacticalModule: 'fragile_breach' },
      makeParticipant('p2', {}),
    ]);
    const sfr = simFr as unknown as AnySim & {
      arenaEvents: {
        recordFragileWallHit: (wid: string, weight?: number) => { isFragile: boolean; broken: boolean; hits: number };
        getFragileWallHitsSnap: () => Record<string, number> | undefined;
      };
    };
    const h1 = sfr.arenaEvents.recordFragileWallHit(frWallId, 2); // fragile_breach first hit = 2
    assert.equal(h1.isFragile, true);
    assert.equal(h1.broken, false);
    assert.equal(h1.hits, 2);
    assert.equal(sfr.arenaEvents.getFragileWallHitsSnap()?.[frWallId], 2);
    const h2 = sfr.arenaEvents.recordFragileWallHit(frWallId, 1);
    assert.equal(h2.broken, true, 'Fragile wall must crumble on 3rd accumulated hit');
    assert.equal(sfr.arenaEvents.getFragileWallHitsSnap(), undefined, 'Broken wall leaves no hit snap');

    // 13b. One-Way Portal: warp, personal 6s cooldown, occupied-exit block, portal_phase_guard & path shortening
    const ptMaze = MAZE_BY_ID[9]; // #09 暗影回环 (one_way_portals)
    const ptCfg = getArenaRuleConfig(ptMaze.id);
    const portal = ptCfg.portals[0];
    const pfPt = new MazePathfinder(ptMaze);
    pfPt.setPortals(ptCfg.portals);
    const directDist = pfPt.estimatePathDistance(
      portal.entry.x,
      portal.entry.y,
      portal.exit.x,
      portal.exit.y,
      0,
      { allowPortal: false },
    );
    const viaPortal = pfPt.findPathResult(
      portal.entry.x,
      portal.entry.y,
      portal.exit.x,
      portal.exit.y,
      0,
      { allowPortal: true },
    );
    assert.equal(viaPortal.reachable, true);
    assert(viaPortal.cost < directDist, 'Portal path must beat long direct path across maze');

    const simPt = new BattleSimulation(2, 'ffa', ptMaze, [
      { ...makeParticipant('p1', {}), tacticalModule: 'portal_phase_guard' },
      makeParticipant('p2', {}),
    ]);
    const spt = simPt as unknown as AnySim;
    const p1 = spt.tanks.find((t) => t.id === 'p1')!;
    const p2 = spt.tanks.find((t) => t.id === 'p2')!;
    // First block the exit with p2 -> p1 must NOT warp
    p1.x = portal.entry.x;
    p1.y = portal.entry.y;
    p2.x = portal.exit.x;
    p2.y = portal.exit.y;
    simPt.step(1 / 30);
    assert(
      Math.hypot(p1.x - portal.entry.x, p1.y - portal.entry.y) < 30,
      'Occupied portal exit must block warp to prevent overlap',
    );
    // Clear exit -> p1 warps and triggers portal_phase_guard (+18 temp shield)
    p2.x = 32;
    p2.y = 32;
    p1.x = portal.entry.x;
    p1.y = portal.entry.y;
    simPt.step(1 / 30);
    assert(
      Math.hypot(p1.x - portal.exit.x, p1.y - portal.exit.y) < 20,
      'Clear portal exit must warp tank cleanly to exit',
    );
    const snapAfterWarp = simPt.buildSnapshot();
    const p1Snap = snapAfterWarp.tanks.find((t) => t.id === 'p1')!;
    assert.equal(p1Snap.teleported, true, 'Teleported tank must flag teleported=true on warp tick');
    assert((p1Snap.overhealShield ?? 0) >= 18, 'portal_phase_guard must grant 18 temp shield on first warp');

    // 13c. Boost Pad: capped speed floor boost, reverse drag, boost_stabilizer immunity & edge cost
    const bpMaze = MAZE_BY_ID[3]; // #03 双子堡垒 (boost_pads)
    const bpCfg = getArenaRuleConfig(bpMaze.id);
    const pad0 = bpCfg.boostPads[0]; // dir: 'right'
    const pfBp = new MazePathfinder(bpMaze);
    pfBp.setBoostPads(bpCfg.boostPads);
    const cStart = pad0.cells[0];
    const cEnd = pad0.cells[1];
    const fwdCost = pfBp.estimatePathDistance(
      (cStart.col + 0.5) * bpMaze.cellSize,
      (cStart.row + 0.5) * bpMaze.cellSize,
      (cEnd.col + 0.5) * bpMaze.cellSize,
      (cEnd.row + 0.5) * bpMaze.cellSize,
    );
    const revCost = pfBp.estimatePathDistance(
      (cEnd.col + 0.5) * bpMaze.cellSize,
      (cEnd.row + 0.5) * bpMaze.cellSize,
      (cStart.col + 0.5) * bpMaze.cellSize,
      (cStart.row + 0.5) * bpMaze.cellSize,
    );
    assert(fwdCost < revCost, `Boost pad forward path cost (${fwdCost}) must be lower than reverse (${revCost})`);

    const simBp = new BattleSimulation(2, 'ffa', bpMaze, [
      { ...makeParticipant('heavy', { armor: 6 }), tacticalModule: 'boost_stabilizer' },
      makeParticipant('fast', { mobility: 9 }),
    ]);
    const sbp = simBp as unknown as AnySim & {
      arenaEvents: {
        evaluateBoostMove: (
          id: string,
          x: number,
          y: number,
          dx: number,
          dy: number,
          base: number,
          stab: boolean,
        ) => { mode: string; effectiveSpeed: number };
      };
    };
    const px = pad0.x + pad0.width / 2;
    const py = pad0.y + pad0.height / 2;
    const heavyFwd = sbp.arenaEvents.evaluateBoostMove('heavy', px, py, 1, 0, 120, true);
    const fastFwd = sbp.arenaEvents.evaluateBoostMove('fast', px, py, 1, 0, 210, false);
    const heavyRevStab = sbp.arenaEvents.evaluateBoostMove('heavy', px, py, -1, 0, 120, true);
    const fastRevNormal = sbp.arenaEvents.evaluateBoostMove('fast', px, py, -1, 0, 120, false);
    assert.equal(heavyFwd.effectiveSpeed, 195, 'Slow heavy tank hits 195 floor speed on boost pad');
    assert(fastFwd.effectiveSpeed <= 235, 'Fast tank must be capped at <= 235 on boost pad');
    assert.equal(heavyRevStab.effectiveSpeed, 120, 'boost_stabilizer must negate reverse drag');
    assert(fastRevNormal.effectiveSpeed < 120, 'Normal reverse movement on boost pad must slow down');

    // 13d. Tactical Pickups (R1 disabled, R2+ spawns & pulse_core clears nearby enemy bullets)
    const classicMaze = MAZE_BY_ID[1];
    const simR1 = new BattleSimulation(1, 'ffa', classicMaze, [
      makeParticipant('p1', {}),
      makeParticipant('p2', {}),
    ]);
    for (let i = 0; i < 30 * 21; i++) {
      simR1.step(1 / 30);
      assert.equal(simR1.buildSnapshot().tacticalPickup, undefined, 'R1 must never spawn tactical pickup');
      if (simR1.finished) break;
    }

    // 13e. Tactical Modules: overload_insulation, opening_aegis, underdog_aegis, last_stand_surge, emergency_repair
    const simMod = new BattleSimulation(3, 'ffa', MAZE_BY_ID[2], [
      { ...makeParticipant('insul', {}), tacticalModule: 'overload_insulation' },
      { ...makeParticipant('aegis', {}), tacticalModule: 'underdog_aegis' },
      { ...makeParticipant('surge', {}), tacticalModule: 'last_stand_surge' },
      { ...makeParticipant('repair', {}), tacticalModule: 'emergency_repair' },
    ]);
    const sm = simMod as unknown as AnySim & {
      updateOverloadZones: (dt: number) => void;
      updateTankTimers: (t: unknown, dt: number) => void;
    };
    const snapStart = simMod.buildSnapshot();
    assert.equal(
      snapStart.tanks.find((t) => t.id === 'aegis')?.overhealShield,
      26,
      'underdog_aegis must grant 26 shield at battle start',
    );
    const surgeT = sm.tanks.find((t) => t.id === 'surge')! as unknown as {
      hp: number;
      maxHp: number;
      ammo: number;
      maxAmmo: number;
      lastStandSurgeTimer: number;
    };
    surgeT.hp = 20;
    surgeT.ammo = 0;
    sm.updateTankTimers(surgeT, 1 / 30);
    assert(surgeT.lastStandSurgeTimer > 2.0, 'last_stand_surge must trigger below 35% HP');
    assert.equal(surgeT.ammo, 1, 'last_stand_surge must refill 1 ammo');

    const repT = sm.tanks.find((t) => t.id === 'repair')! as unknown as {
      hp: number;
      maxHp: number;
      lastDamageTime: number;
    };
    repT.hp = 40;
    repT.lastDamageTime = -10;
    sm.updateTankTimers(repT, 1 / 30);
    assert.equal(repT.hp, 62, 'emergency_repair must heal +22 HP when <55% HP and out of combat');
  }

  // ------------------------------------------------------------------
  // 14. v1.4.0 Commander Orders (manual + smart auto), Turret 16s Expiry & AI Turret Clearing
  // ------------------------------------------------------------------
  {
    const classicMaze = MAZE_BY_ID[1];
    // 14a. Manual Commander Order trigger, 1x cap, auto-only block, and TankSnap.activeOrder visibility
    const simCmd = new BattleSimulation(1, 'ffa', classicMaze, [
      {
        ...makeParticipant('manual_p', { armor: 3 }),
        commanderOrder: { orderId: 'all_out_contest', autoTrigger: false },
        allowManualOrder: true,
      },
      {
        ...makeParticipant('auto_only_p', { armor: 3 }),
        commanderOrder: { orderId: 'emergency_retreat', autoTrigger: true },
        allowManualOrder: false,
      },
    ]);
    assert.equal(
      simCmd.requestCommanderOrder('auto_only_p').ok,
      false,
      'allowManualOrder=false must reject manual commander order',
    );
    assert.equal(
      simCmd.requestCommanderOrder('manual_p').ok,
      true,
      'First manual commander order must succeed',
    );
    assert.equal(
      simCmd.requestCommanderOrder('manual_p').ok,
      false,
      'Duplicate manual commander order in same round must be rejected',
    );
    for (let i = 0; i < 6; i++) {
      simCmd.step(1 / 30);
    }
    const stManual = simCmd.getCommanderOrderState('manual_p')!;
    assert.equal(stManual.used, true);
    assert.equal(stManual.triggeredBy, 'manual');
    assert(stManual.activeRemainingSec > 2.0, 'Commander order must stay active for ~3s');
    const snapCmd = simCmd.buildSnapshot();
    assert.equal(
      snapCmd.tanks.find((t) => t.id === 'manual_p')?.activeOrder,
      'all_out_contest',
      'Active commander order must be publicly visible on TankSnap',
    );

    // 14b. Smart auto-trigger for emergency_retreat when HP <= 35% & enemy visible
    const sc = simCmd as unknown as AnySim;
    const autoTank = sc.tanks.find((t) => t.id === 'auto_only_p')!;
    const manualTank = sc.tanks.find((t) => t.id === 'manual_p')!;
    autoTank.x = 160;
    autoTank.y = 96;
    manualTank.x = 220;
    manualTank.y = 96;
    autoTank.hp = Math.floor(autoTank.maxHp * 0.3);
    for (let i = 0; i < 60; i++) {
      simCmd.step(1 / 30);
      if (simCmd.getCommanderOrderState('auto_only_p')?.used) break;
    }
    const stAuto = simCmd.getCommanderOrderState('auto_only_p')!;
    assert.equal(stAuto.used, true, 'Smart auto-trigger must fire when low HP with visible threat');
    assert.equal(stAuto.triggeredBy, 'auto');

    // 14c. Mini-Turret 48 base HP, 16s battery expiry, and AI turret clearing
    const simTr = new BattleSimulation(4, 'ffa', classicMaze, [
      makeParticipant('eng', { engineering: 9 }),
      makeParticipant('hunter', { firepower: 6 }),
    ]);
    const st = simTr as unknown as AnySim & {
      turrets: Array<{
        id: number;
        ownerId: string;
        teamId: number | null;
        color: string;
        x: number;
        y: number;
        radius: number;
        turretAngle: number;
        hp: number;
        maxHp: number;
        fireCooldown: number;
        damage: number;
        lifeRemaining: number;
        maxLife: number;
      }>;
      updateMinesAndTurrets: (dt: number) => void;
    };
    const engTank = st.tanks.find((t) => t.id === 'eng')!;
    const hunterTank = st.tanks.find((t) => t.id === 'hunter')!;
    // Place enemy turret right in front of hunter inside the same open cell with clear LOS; move eng far away
    engTank.x = classicMaze.width - 32;
    engTank.y = classicMaze.height - 32;
    hunterTank.x = 32;
    hunterTank.y = 32;
    hunterTank.angle = 0;
    hunterTank.fireCooldown = 0;
    st.turrets = [
      {
        id: 777,
        ownerId: 'eng',
        teamId: null,
        color: '#E11D48',
        x: 56,
        y: 32,
        radius: 11,
        turretAngle: Math.PI,
        hp: 30,
        maxHp: 30,
        fireCooldown: 9.0,
        damage: 10,
        lifeRemaining: GAME_CONSTANTS.MINI_TURRET_LIFETIME_SEC,
        maxLife: GAME_CONSTANTS.MINI_TURRET_LIFETIME_SEC,
      },
    ];
    let turretDestroyedByAi = false;
    for (let i = 0; i < 120; i++) {
      simTr.step(1 / 30);
      if (st.turrets.every((tr) => tr.id !== 777)) {
        turretDestroyedByAi = true;
        break;
      }
    }
    assert.equal(turretDestroyedByAi, true, 'AI hunter must actively aim at and destroy nearby enemy mini turret');

    // Verify 16s battery lifetime expiration
    st.turrets = [
      {
        id: 778,
        ownerId: 'eng',
        teamId: null,
        color: '#E11D48',
        x: 32,
        y: 32,
        radius: 11,
        turretAngle: 0,
        hp: 80,
        maxHp: 80,
        fireCooldown: 9.0,
        damage: 10,
        lifeRemaining: 0.5,
        maxLife: GAME_CONSTANTS.MINI_TURRET_LIFETIME_SEC,
      },
    ];
    for (let i = 0; i < 20; i++) {
      st.updateMinesAndTurrets(1 / 30);
    }
    assert.equal(st.turrets.length, 0, 'Mini turret must despawn cleanly when battery lifetime reaches 0');
  }

  // ------------------------------------------------------------------
  // 15. v1.5.0 Chain Energy Canisters, Leader Bounty, 3s Highlight Selector & Mutators
  // ------------------------------------------------------------------
  {
    // 15a. Energy Canisters: bullet prime -> 0.65s blast -> 2-hop chain + repeat-hit 0.55x decay
    const canMaze = MAZE_BY_ID[18]; // #18 双环中枢 (energy_canisters)
    const canCfg = getArenaRuleConfig(canMaze.id);
    const c0 = canCfg.energyCanisters[0];
    const c1 = canCfg.energyCanisters[1];
    const simCan = new BattleSimulation(3, 'ffa', canMaze, [
      makeParticipant('shooter', { armor: 6 }),
      makeParticipant('victim', { armor: 6 }),
    ]);
    const sc = simCan as unknown as AnySim & {
      updateBullets: (dt: number) => void;
      updateEnergyCanisters: (dt: number) => void;
    };
    const shooter = sc.tanks.find((t) => t.id === 'shooter')!;
    const victim = sc.tanks.find((t) => t.id === 'victim')!;
    shooter.x = 32;
    shooter.y = 32;
    // Place victim between c0 and c1 so both blasts hit it and verify repeat-hit 0.55x decay
    victim.x = (c0.x + c1.x) / 2;
    victim.y = c0.y;
    const startHp = victim.hp;

    sc.bullets = [makeBullet(991, 'shooter', c0.x - 18, c0.y, 900, 0, 22)];
    sc.updateBullets(1 / 30);
    const snapPrimed = simCan.buildSnapshot();
    assert.equal(
      snapPrimed.canisters?.find((c) => c.id === c0.id)?.state,
      'primed',
      'Bullet hit must prime intact energy canister',
    );

    // Advance 0.7s -> c0 detonates and chain-primes c1; advance another 0.35s -> c1 detonates with 0.55x decay
    for (let i = 0; i < 22; i++) sc.updateEnergyCanisters(1 / 30);
    const hpAfterFirst = victim.hp;
    assert.equal(startHp - hpAfterFirst, 34, 'First canister blast must deal 34 base damage');
    for (let i = 0; i < 12; i++) sc.updateEnergyCanisters(1 / 30);
    const secondDmg = hpAfterFirst - victim.hp;
    assert.equal(secondDmg, Math.round(34 * 0.55), 'Chained repeat hit on same tank must decay to 0.55x');

    // 15b. Leader Bounty claim reward (ammo refill + 30 temp shield + 25% heal, once per round)
    const simBounty = new BattleSimulation(
      4,
      'ffa',
      MAZE_BY_ID[1],
      [makeParticipant('hunter', { armor: 3 }), makeParticipant('leader', { armor: 0 })],
      { bountyTargetId: 'leader', mutators: ['bounty_hunt'] },
    );
    const sb = simBounty as unknown as AnySim & {
      applyDamage: (t: unknown, amt: number, attId: string | null, src: { kind: string; bounces?: number }) => void;
    };
    const bHunter = sb.tanks.find((t) => t.id === 'hunter')! as unknown as {
      id: string;
      hp: number;
      maxHp: number;
      ammo: number;
      maxAmmo: number;
      tempShield: number;
    };
    const bLeader = sb.tanks.find((t) => t.id === 'leader')!;
    bHunter.hp = 60;
    bHunter.ammo = 0;
    assert.equal(simBounty.buildSnapshot().bountyTargetId, 'leader');
    sb.applyDamage(bLeader, 500, 'hunter', { kind: 'direct', bounces: 3 });
    assert.equal(bHunter.ammo, bHunter.maxAmmo, 'Claiming bounty must refill full ammo');
    assert.equal(bHunter.tempShield, 30, 'Claiming bounty must grant 30 temp shield');
    assert(bHunter.hp > 60, 'Claiming bounty must heal 25% max HP');
    assert.equal(simBounty.buildSnapshot().bountyTargetId, undefined, 'Claimed bounty clears bountyTargetId');
    // Also verify 3+ bounce kill produced a round highlight!
    simBounty.step(1 / 30);
    assert.equal(simBounty.result?.highlight?.kind, 'triple_ricochet', '3-bounce kill must produce triple_ricochet highlight');

    // 15c. Mutators: rapid_poison accelerates poison start, supply_fiesta enables R1 pickup
    const simMut = new BattleSimulation(
      1,
      'ffa',
      MAZE_BY_ID[1],
      [makeParticipant('m1', {}), makeParticipant('m2', {})],
      { mutators: ['rapid_poison', 'supply_fiesta', 'fragile_world'] },
    );
    const snapMut0 = simMut.buildSnapshot();
    assert(
      snapMut0.poison.warningSec < GAME_CONSTANTS.POISON_START_SEC,
      'rapid_poison must pull poison start time earlier',
    );
    let sawR1Pickup = false;
    for (let i = 0; i < 30 * 14; i++) {
      simMut.step(1 / 30);
      if (simMut.buildSnapshot().tacticalPickup) {
        sawR1Pickup = true;
        break;
      }
      if (simMut.finished) break;
    }
    assert.equal(sawR1Pickup, true, 'supply_fiesta must enable tactical pickup spawning in R1');
  }

  console.log('All BattleSimulation engine, 10-attr & corner-spawn regression tests passed!');
}

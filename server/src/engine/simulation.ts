import {
  AI_DIFFICULTY_META,
  type AiDifficulty,
  type ArenaRuleId,
  type Attributes,
  type BadgeId,
  type BattleEventSchedule,
  type BattleSnapshot,
  BOUNTY_CONSTANTS,
  type BrainStrategy,
  type BulletSnap,
  type BulletSubEvent,
  type CheckpointSnap,
  type ChestSnap,
  cloneCommanderOrderConfig,
  COMMANDER_ORDER_DURATION_SEC,
  COMMANDER_ORDER_META,
  type CommanderOrderConfig,
  type CommanderOrderId,
  type CommanderOrderRuntimeSnap,
  type ComputedTankStats,
  computeTankStats,
  ENERGY_CANISTER_CONSTANTS,
  type FinalKillTrace,
  GAME_CONSTANTS,
  type GameMode,
  getArenaRuleConfig,
  getBattleEventSchedule,
  type GoldenWarningSnap,
  type KillCause,
  type KillFeedItem,
  type MazeDef,
  type MineSnap,
  normalizeAiDifficulty,
  type ObservedPublicClue,
  OVERLOAD_ZONE_CONSTANTS,
  type OverloadZonePhase,
  type OverloadZoneSnap,
  type PartyMutatorId,
  type ProphetHint,
  type RoundHighlightMeta,
  type SelfBadgeImpact,
  type SelfDeathDamageEntry,
  type SelfDeathRecap,
  type SelfRoundAttribution,
  type SpawnPoint,
  TACTICAL_PICKUP_CONSTANTS,
  TACTICAL_PICKUP_META,
  type TacticalModuleId,
  type TacticalPickupKind,
  type TacticalPickupWarningSnap,
  type TankSnap,
  type TurretSnap,
  type VfxEvent,
  type VfxType,
  type WreckSnap,
} from '@tank-war/shared';
import {
  angleDiff,
  clamp,
  dist,
  distSq,
  findAnalyticalRicochetAngles,
  hasLineOfSight,
  intersectSegmentCircle,
  normalizeAngle,
  resolveCircleWalls,
  type RicochetTarget,
  sweepBulletAgainstWalls,
  traceRicochetShot,
  type Vec2,
} from './geometry.js';
import { ArenaEventsController } from './arenaEvents.js';
import { MazePathfinder, type PathSearchOptions } from './pathfinding.js';
import {
  type PickupParticipantRef,
  TacticalPickupController,
} from './tacticalPickups.js';

export interface SimParticipant {
  id: string;
  name: string;
  color: string;
  teamId: number | null;
  attributes: Attributes;
  strategy: BrainStrategy;
  aiDifficulty?: AiDifficulty;
  economyRankRatio?: number;
  tacticalModule?: TacticalModuleId | null;
  commanderOrder?: CommanderOrderConfig;
  allowManualOrder?: boolean;
}

interface TankEntity {
  id: string;
  name: string;
  color: string;
  teamId: number | null;
  attributes: Attributes;
  strategy: BrainStrategy;
  aiDifficulty: AiDifficulty;
  stats: ComputedTankStats;

  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  turretAngle: number;
  hp: number;
  maxHp: number;
  alive: boolean;

  ammo: number;
  maxAmmo: number;
  reloadTimer: number;
  fireCooldown: number;
  shotCounter: number;
  pendingBurstTimer: number;
  pendingBurstAngle: number;

  lastDamageTime: number;
  lastHitTime: number;
  lastFireTime: number;
  lastSplashTime: number;
  lastSplashOwnerId: string | null;
  bastionUsed: boolean;
  invulnTimer: number;
  frenzyTimer: number;
  frenzyPendingTimer: number;
  dashCooldown: number;
  dashTimer: number;
  dashDirX: number;
  dashDirY: number;
  phantomCooldown: number;
  stationaryTime: number;
  cloaked: boolean;
  effectiveRadius: number;

  // 10-attr extended combat state
  overhealShield: number;
  tempShield: number;
  tempShieldTimer: number;
  resupplyBuffTimer: number;
  pulseCoreTimer: number;
  economyRankRatio: number;
  tacticalModule: TacticalModuleId | null;
  tacticalModuleConsumed: boolean;
  lastStandSurgeTimer: number;
  commanderOrderId: CommanderOrderId;
  commanderAutoTrigger: boolean;
  commanderAllowManual: boolean;
  commanderOrderUsed: boolean;
  commanderOrderTimer: number;
  commanderOrderTriggeredBy?: 'manual' | 'auto';
  commanderFocusTargetId: string | null;
  pendingManualOrder: boolean;
  slowTimer: number;
  slowFactor: number; // e.g. 0.25 means -25% speed
  reloadSlowTimer: number;
  silenceTimer: number;
  disruptCooldown: number;
  empPulseCooldown: number;
  mineCooldown: number;
  orbitShieldReady: boolean;
  orbitShieldCooldown: number;
  orbitShieldAngle: number;
  turretCooldown: number;
  recentDamagers: Map<string, number>;

  // AI state
  macroTimer: number;
  path: Vec2[];
  goalPos: Vec2 | null;
  patrolPos: Vec2 | null;
  targetEnemyId: string | null;
  lastSeenEnemies: Map<string, { x: number; y: number; time: number }>;
  lastProgressPos: Vec2;
  stuckTimer: number;
  wiggleTimer: number;
  wiggleAngle: number;
  aimAngle: number;
  hasValidShot: boolean;

  // Round stats
  killsThisRound: number;
  assistsThisRound: number;
  capturesThisRound: number;
  capturePointsThisRound: number;
  chestsThisRound: number;
  damageDealt: number;
  damageTakenHp: number;
  damageBlockedShield: number;
  damageTakenByCause: Partial<Record<KillCause, number>>;
  wallsBroken: number;
  teamAssistCaptures: number;
  multiBounceKillsThisRound: number;
  tripleRicochetKillsThisRound: number;
  lowHpClutchKillsThisRound: number;
  decisiveClutch10PctThisRound: boolean;
  zoneControlSecThisRound: number;
  hazardImpactThisRound: number;
  lastFragileBreakAt: number;
  selfKilled: boolean;
  deathCause?: KillCause;
  bastionTriggered: boolean;
  eliminatedAt: number | null; // elapsedSec when eliminated
  teleportedThisTick: boolean;
  intentHint?: string;
  damageLog: Array<{
    time: number;
    sourceId: string;
    sourceName: string;
    color: string;
    amount: number;
    cause: KillCause;
  }>;
  deathRecap?: SelfDeathRecap;
  badgeMetrics: {
    bastionAt: number | null;
    bastionBulletsCleared: number;
    bastionPostKills: number;
    empSilenced: number;
    empBulletsCleared: number;
    empDisrupts: number;
    magneticCurves: number;
    magneticHits: number;
    sniperPierces: number;
    sniperHits: number;
    lifestealHealed: number;
    overhealAbsorbed: number;
    regenHealed: number;
    bloodHarvestHealed: number;
    orbitBlocks: number;
    phantomDodges: number;
    critCount: number;
    critBonusDamage: number;
    mineHits: number;
    turretHits: number;
    ricochetAmpHits: number;
    armorPiercingBonus: number;
  };
}

interface BulletEntity {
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
  actuallyCurved?: boolean;
  ricochetAmp: boolean;
  armorPiercing: boolean;
  isSniperBeam?: boolean;
  pierceRemaining?: number;
  isTurretShot?: boolean;
  isCrit?: boolean;
  ignoredTankIds?: Set<string>;
  tracePoints?: Array<{ x: number; y: number }>;
  removed?: boolean;
}

interface MineEntity {
  id: number;
  ownerId: string;
  teamId: number | null;
  color: string;
  x: number;
  y: number;
  radius: number;
  armTimer: number;
  damage: number;
}

interface TurretEntity {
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
}

interface CheckpointEntity {
  id: number;
  x: number;
  y: number;
  radius: number;
  kind: 'normal' | 'golden';
  points: number;
  progress: number; // 0..1
  capturingOwner: string | null; // playerId in FFA or `team_${teamId}` in Team
  capturingTankId: string | null;
  capturingColor: string | null;
  graceTimer: number; // for fast_hack 2s grace
  contested: boolean;
  teamBoosted: boolean;
}

interface ChestEntity {
  id: number;
  x: number;
  y: number;
  radius: number;
}

interface ScheduledSpawn {
  kind: 'normal' | 'golden' | 'chest';
  x: number;
  y: number;
  spawnAt: number;
}

interface OverloadZoneEntity {
  id: string;
  col: number;
  row: number;
  x: number;
  y: number;
  radius: number;
  phase: OverloadZonePhase;
  dwellSec: number;
  timerSec: number;
  lastTriggererId: string | null;
}

export interface BattleResult {
  durationSec: number;
  winnerOwnerKey: string; // playerId in FFA, or `team_${teamId}` in Team
  eliminationOrder: string[]; // ownerKeys in order of elimination (first eliminated -> index 0)
  perPlayerStats: Record<
    string,
    {
      kills: number;
      assists: number;
      captures: number;
      capturePoints: number;
      chests: number;
      damageDealt: number;
      damageTakenHp: number;
      damageBlockedShield: number;
      damageTakenByCause: Partial<Record<KillCause, number>>;
      wallsBroken: number;
      teamAssistCaptures: number;
      multiBounceKills: number;
      tripleRicochetKills: number;
      lowHpClutchKills: number;
      decisiveClutch10Pct: boolean;
      zoneControlSec: number;
      hazardImpact: number;
      selfKilled: boolean;
      deathCause?: KillCause;
      bastionTriggered: boolean;
      aliveAtEnd: boolean;
      hpRemaining: number;
    }
  >;
  perPlayerAttributions: Record<string, SelfRoundAttribution>;
  publicClues: ObservedPublicClue[];
  tacticalPickupCollectorId?: string;
  tacticalPickupKind?: TacticalPickupKind;
  highlight?: RoundHighlightMeta;
}

export function assignParticipantSpawns(
  maze: MazeDef,
  mode: GameMode,
  participants: ReadonlyArray<{ id: string; teamId: number | null }>,
): SpawnPoint[] {
  const shuffleIdx = (arr: number[]): number[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const makeCellSpawn = (r: number, c: number): SpawnPoint => {
    const x = (c + 0.5) * maze.cellSize;
    const y = (r + 0.5) * maze.cellSize;
    const angle = Math.atan2(maze.height / 2 - y, maze.width / 2 - x);
    return { x, y, angle };
  };

  if (mode !== 'team') {
    const pool =
      participants.length <= 4 && maze.spawns.length >= 4
        ? maze.spawns.slice(0, 4)
        : maze.spawns;
    const order = shuffleIdx(pool.map((_, i) => i));
    return participants.map((_, idx) => pool[order[idx % order.length]]);
  }

  const corners: Array<{ r: number; c: number }> = [
    { r: 0, c: 0 },
    { r: 0, c: maze.cols - 1 },
    { r: maze.rows - 1, c: 0 },
    { r: maze.rows - 1, c: maze.cols - 1 },
  ];

  const teamGroups = new Map<number, number[]>();
  participants.forEach((p, idx) => {
    const tid = p.teamId ?? idx;
    const list = teamGroups.get(tid) ?? [];
    list.push(idx);
    teamGroups.set(tid, list);
  });

  const teamIds = Array.from(teamGroups.keys());
  let chosenCornerOrder: number[];
  if (teamIds.length === 2) {
    const pair = Math.random() < 0.5 ? [0, 3] : [1, 2];
    chosenCornerOrder = Math.random() < 0.5 ? pair : [pair[1], pair[0]];
  } else {
    chosenCornerOrder = shuffleIdx([0, 1, 2, 3]);
  }

  const usedCells = new Set<string>();
  const result: SpawnPoint[] = new Array(participants.length);

  teamIds.forEach((tid, tIdx) => {
    const memberIndices = teamGroups.get(tid)!;
    const corner = corners[chosenCornerOrder[tIdx % corners.length]];

    const candidates: Array<{ r: number; c: number; d: number }> = [];
    for (let r = 0; r < maze.rows; r++) {
      for (let c = 0; c < maze.cols; c++) {
        const dr = r - corner.r;
        const dc = c - corner.c;
        candidates.push({ r, c, d: Math.hypot(dr, dc) });
      }
    }
    candidates.sort((a, b) => a.d - b.d);

    for (const pIdx of memberIndices) {
      const picked = candidates.find((cell) => !usedCells.has(`${cell.r}_${cell.c}`)) ?? candidates[0];
      usedCells.add(`${picked.r}_${picked.c}`);
      result[pIdx] = makeCellSpawn(picked.r, picked.c);
    }
  });

  return result;
}

const WALL_HALF = GAME_CONSTANTS.WALL_THICKNESS / 2;

export interface CombatTuning {
  ricochetBonus?: number;
  rushRetreatHp?: number;
  pulseCooldown?: number;
  regenPerSec?: number;
  turretDamage?: number;
}

export class BattleSimulation {
  private readonly tuning?: CombatTuning;
  readonly round: number;
  readonly mode: GameMode;
  readonly maze: MazeDef;
  readonly arenaRuleId: ArenaRuleId;
  readonly schedule: BattleEventSchedule;
  private readonly pathfinder: MazePathfinder;
  private readonly arenaEvents: ArenaEventsController;
  private readonly tacticalPickups: TacticalPickupController;
  private tacticalPickupCollectorId?: string;
  private tacticalPickupKind?: TacticalPickupKind;
  private readonly destroyedWalls = new Set<string>();
  private readonly absorberWalls = new Set<string>();
  private readonly overloadZones: OverloadZoneEntity[] = [];
  private readonly mutators = new Set<PartyMutatorId>();
  private readonly bountyTargetId: string | null;
  private bountyClaimed = false;
  private readonly canisterChainHits = new Map<string, number>();
  private bestHighlight: RoundHighlightMeta | null = null;

  private readonly tanks: TankEntity[] = [];
  private readonly tankById = new Map<string, TankEntity>();
  private bullets: BulletEntity[] = [];
  private checkpoints: CheckpointEntity[] = [];
  private chests: ChestEntity[] = [];
  private mines: MineEntity[] = [];
  private turrets: TurretEntity[] = [];
  private wrecks: WreckSnap[] = [];
  private scheduledSpawns: ScheduledSpawn[] = [];

  private nextBulletId = 1;
  private nextEventId = 1;
  private nextVfxId = 1;
  private nextKillFeedId = 1;
  private pendingVfx: VfxEvent[] = [];
  private pendingBulletEvents: BulletSubEvent[] = [];
  private lastKillTrace?: FinalKillTrace;
  private lastKillTraceAt = -99;
  private publicClueMap = new Map<string, Set<string>>();
  private killFeed: KillFeedItem[] = [];

  elapsedSec = 0;
  tickSeq = 0;
  finished = false;
  result: BattleResult | null = null;

  private nextNormalCpTime: number = GAME_CONSTANTS.CHECKPOINT_FIRST_SEC;
  private goldenScheduled = false;
  private chestScheduled = false;

  // Poison zone state
  private readonly isGuaranteedFinalDuel: boolean;
  private effectivePoisonStartSec: number;
  private lastCombatOrCapSec = 0;
  private poisonCenterX: number;
  private poisonCenterY: number;
  private poisonMaxRadius: number;
  private poisonCurrentRadius: number;
  private poisonActive = false;
  private poisonDps = 0;

  // Elimination order (ownerKey: playerId or `team_${teamId}`)
  private eliminationOrder: string[] = [];
  private eliminatedOwners = new Set<string>();

  constructor(
    round: number,
    mode: GameMode,
    maze: MazeDef,
    participants: SimParticipant[],
    options?: {
      isGuaranteedFinalDuel?: boolean;
      mutators?: readonly PartyMutatorId[];
      bountyTargetId?: string | null;
      tuning?: CombatTuning;
      preassignedSpawns?: ReadonlyMap<string, SpawnPoint>;
    },
  ) {
    this.tuning = options?.tuning;
    this.round = round;
    this.mode = mode;
    this.maze = maze;
    this.isGuaranteedFinalDuel = Boolean(options?.isGuaranteedFinalDuel);
    if (options?.mutators) {
      for (const m of options.mutators) this.mutators.add(m);
    }
    this.bountyTargetId = options?.bountyTargetId ?? null;
    this.schedule = getBattleEventSchedule(
      round,
      mode,
      participants.length,
      this.isGuaranteedFinalDuel,
    );
    this.effectivePoisonStartSec = this.mutators.has('rapid_poison')
      ? Math.max(8, Math.round(this.schedule.poisonStartSec * 0.6))
      : this.schedule.poisonStartSec;
    this.nextNormalCpTime = this.schedule.firstNormalSec;
    this.pathfinder = new MazePathfinder(maze);

    const arenaCfg = getArenaRuleConfig(maze.id);
    this.arenaRuleId = arenaCfg.ruleId;
    this.arenaEvents = new ArenaEventsController(maze, arenaCfg);
    for (const wid of arenaCfg.absorberWallIds) {
      this.absorberWalls.add(wid);
    }
    if (this.mutators.has('fragile_world')) {
      const extraFragile = maze.walls
        .filter((w) => w.destructible && !this.absorberWalls.has(w.id) && !this.arenaEvents.isFragileWall(w.id))
        .filter((_, idx) => (idx + round) % 4 === 0)
        .slice(0, 8)
        .map((w) => w.id);
      this.arenaEvents.addExtraFragileWalls(extraFragile);
    }
    this.pathfinder.setBoostPads(arenaCfg.boostPads);
    this.pathfinder.setPortals(arenaCfg.portals);
    this.tacticalPickups = new TacticalPickupController(
      round,
      this.isGuaranteedFinalDuel,
      mode,
      maze,
      arenaCfg,
      this.pathfinder,
      { supplyFiesta: this.mutators.has('supply_fiesta') },
    );
    for (const oz of arenaCfg.overloadZones) {
      this.overloadZones.push({
        id: oz.id,
        col: oz.col,
        row: oz.row,
        x: oz.x,
        y: oz.y,
        radius: oz.radius,
        phase: 'idle',
        dwellSec: 0,
        timerSec: 0,
        lastTriggererId: null,
      });
    }

    this.poisonCenterX = maze.width / 2;
    this.poisonCenterY = maze.height / 2;
    this.poisonMaxRadius = Math.hypot(maze.width / 2, maze.height / 2) + 24;
    this.poisonCurrentRadius = this.poisonMaxRadius;

    // Assign spawn points (reusing pre-announced prep spawns whenever provided so prep == battle frame 0)
    const fallbackSpawns = assignParticipantSpawns(maze, mode, participants);
    const assignedSpawns = participants.map(
      (p, idx) => options?.preassignedSpawns?.get(p.id) ?? fallbackSpawns[idx],
    );

    participants.forEach((p, idx) => {
      const sp = assignedSpawns[idx];
      const stats = computeTankStats(p.attributes);
      const aiDifficulty: AiDifficulty = normalizeAiDifficulty(
        p.aiDifficulty ?? GAME_CONSTANTS.DEFAULT_AI_DIFFICULTY,
      );
      const selectedMod: TacticalModuleId | null = p.tacticalModule ?? null;
      const orderCfg = cloneCommanderOrderConfig(p.commanderOrder);
      const initTempShield =
        selectedMod === 'underdog_aegis' ? 26 : selectedMod === 'opening_aegis' ? 18 : 0;
      const initTempShieldSec =
        selectedMod === 'underdog_aegis' ? 15.0 : selectedMod === 'opening_aegis' ? 12.0 : 0;
      const tank: TankEntity = {
        id: p.id,
        name: p.name,
        color: p.color,
        teamId: p.teamId,
        attributes: { ...p.attributes },
        strategy: { ...p.strategy },
        aiDifficulty,
        stats,
        x: sp.x,
        y: sp.y,
        vx: 0,
        vy: 0,
        angle: sp.angle,
        turretAngle: sp.angle,
        hp: stats.maxHp,
        maxHp: stats.maxHp,
        alive: true,
        ammo: stats.maxAmmo,
        maxAmmo: stats.maxAmmo,
        reloadTimer: 0,
        fireCooldown: GAME_CONSTANTS.OPENING_FIRE_HOLD_SEC,
        shotCounter: 0,
        pendingBurstTimer: 0,
        pendingBurstAngle: sp.angle,
        lastDamageTime: -99,
        lastHitTime: -99,
        lastFireTime: -99,
        lastSplashTime: -99,
        lastSplashOwnerId: null,
        bastionUsed: false,
        invulnTimer: 0,
        frenzyTimer: 0,
        frenzyPendingTimer: 0,
        dashCooldown: 0,
        dashTimer: 0,
        dashDirX: 0,
        dashDirY: 0,
        phantomCooldown: 0,
        stationaryTime: 0,
        cloaked: false,
        effectiveRadius: GAME_CONSTANTS.TANK_RADIUS,
        overhealShield: 0,
        tempShield: initTempShield,
        tempShieldTimer: initTempShieldSec,
        resupplyBuffTimer: 0,
        pulseCoreTimer: 0,
        economyRankRatio: p.economyRankRatio ?? 0.5,
        tacticalModule: selectedMod,
        tacticalModuleConsumed: selectedMod === 'opening_aegis' || selectedMod === 'underdog_aegis',
        lastStandSurgeTimer: 0,
        commanderOrderId: orderCfg.orderId,
        commanderAutoTrigger: orderCfg.autoTrigger,
        commanderAllowManual: p.allowManualOrder !== false,
        commanderOrderUsed: false,
        commanderOrderTimer: 0,
        commanderOrderTriggeredBy: undefined,
        commanderFocusTargetId: null,
        pendingManualOrder: false,
        slowTimer: 0,
        slowFactor: 0,
        reloadSlowTimer: 0,
        silenceTimer: 0,
        disruptCooldown: 0,
        empPulseCooldown: 4.0,
        mineCooldown: 3.5 * stats.gadgetCdMult,
        orbitShieldReady: stats.badges.has('orbit_shield'),
        orbitShieldCooldown: 0,
        orbitShieldAngle: Math.random() * Math.PI * 2,
        turretCooldown: 2.0 * stats.gadgetCdMult,
        recentDamagers: new Map(),
        macroTimer: Math.random() * AI_DIFFICULTY_META[aiDifficulty].macroInterval, // stagger AI macro ticks
        path: [],
        goalPos: null,
        patrolPos: null,
        targetEnemyId: null,
        lastSeenEnemies: new Map(),
        lastProgressPos: { x: sp.x, y: sp.y },
        stuckTimer: 0,
        wiggleTimer: 0,
        wiggleAngle: 0,
        aimAngle: sp.angle,
        hasValidShot: false,
        killsThisRound: 0,
        assistsThisRound: 0,
        capturesThisRound: 0,
        capturePointsThisRound: 0,
        chestsThisRound: 0,
        damageDealt: 0,
        damageTakenHp: 0,
        damageBlockedShield: 0,
        damageTakenByCause: {},
        wallsBroken: 0,
        teamAssistCaptures: 0,
        multiBounceKillsThisRound: 0,
        tripleRicochetKillsThisRound: 0,
        lowHpClutchKillsThisRound: 0,
        decisiveClutch10PctThisRound: false,
        zoneControlSecThisRound: 0,
        hazardImpactThisRound: 0,
        lastFragileBreakAt: -99,
        selfKilled: false,
        deathCause: undefined,
        bastionTriggered: false,
        eliminatedAt: null,
        teleportedThisTick: false,
        intentHint: undefined,
        damageLog: [],
        deathRecap: undefined,
        badgeMetrics: {
          bastionAt: null,
          bastionBulletsCleared: 0,
          bastionPostKills: 0,
          empSilenced: 0,
          empBulletsCleared: 0,
          empDisrupts: 0,
          magneticCurves: 0,
          magneticHits: 0,
          sniperPierces: 0,
          sniperHits: 0,
          lifestealHealed: 0,
          overhealAbsorbed: 0,
          regenHealed: 0,
          bloodHarvestHealed: 0,
          orbitBlocks: 0,
          phantomDodges: 0,
          critCount: 0,
          critBonusDamage: 0,
          mineHits: 0,
          turretHits: 0,
          ricochetAmpHits: 0,
          armorPiercingBonus: 0,
        },
      };
      this.tanks.push(tank);
      this.tankById.set(tank.id, tank);
    });

    // Pre-schedule first normal checkpoint (avoid colliding with golden window in late_duel)
    this.scheduleNormalCheckpoint(this.nextNormalCpTime);

    // Pre-schedule Respec Chest if not suppressed by round / guaranteed-final-duel schedule
    if (!this.schedule.suppressChest) {
      const chestAt =
        this.schedule.chestMinSec +
        Math.random() * (this.schedule.chestMaxSec - this.schedule.chestMinSec);
      const pos = this.pickNeutralJunction(false);
      this.scheduledSpawns.push({ kind: 'chest', x: pos.x, y: pos.y, spawnAt: chestAt });
      this.chestScheduled = true;
    }
  }

  private ownerKeyOf(tank: TankEntity): string {
    return this.mode === 'team' && tank.teamId !== null ? `team_${tank.teamId}` : tank.id;
  }

  private areAllies(a: { id: string; teamId: number | null }, b: { id: string; teamId: number | null }): boolean {
    if (a.id === b.id) return true;
    return this.mode === 'team' && a.teamId !== null && a.teamId === b.teamId;
  }

  private emitVfx(type: VfxType, x: number, y: number, extra?: Partial<VfxEvent>): void {
    this.pendingVfx.push({
      id: this.nextVfxId++,
      type,
      x,
      y,
      ...extra,
    });
  }

  private addFeed(
    text: string,
    color: string,
    meta?: Omit<KillFeedItem, 'id' | 'text' | 'color'>,
  ): void {
    this.killFeed.unshift({
      id: this.nextKillFeedId++,
      text,
      color,
      ...meta,
    });
    if (this.killFeed.length > 6) {
      this.killFeed.pop();
    }
  }

  private pickFairGoldenJunction(): Vec2 {
    const cx = this.maze.width / 2;
    const cy = this.maze.height / 2;
    const aliveTanks = this.tanks.filter((t) => t.alive);
    const basePool = this.maze.junctions.filter((j) => {
      const tooCloseCp = this.checkpoints.some((c) => dist(c.x, c.y, j.x, j.y) < 88);
      const tooCloseSched = this.scheduledSpawns.some((s) => dist(s.x, s.y, j.x, j.y) < 72);
      return !tooCloseCp && !tooCloseSched;
    });
    const pool = basePool.length > 0 ? basePool : this.maze.junctions;
    const central = [...pool]
      .sort((a, b) => distSq(a.x, a.y, cx, cy) - distSq(b.x, b.y, cx, cy))
      .slice(0, Math.min(6, pool.length));

    if (aliveTanks.length < 2 || central.length <= 1) {
      return this.pickNeutralJunction(true);
    }

    // Score top central junctions by fairness (small arrival gap between the two closest factions) + centrality
    let bestPos: Vec2 = { x: central[0].x, y: central[0].y };
    let bestScore = Infinity;

    for (const j of central) {
      // Closest path length per alive faction
      const byOwner = new Map<string, number>();
      for (const t of aliveTanks) {
        const path = this.pathfinder.findPath(t.x, t.y, j.x, j.y);
        let len = 0;
        let px = t.x;
        let py = t.y;
        for (const wp of path) {
          len += dist(px, py, wp.x, wp.y);
          px = wp.x;
          py = wp.y;
        }
        const ok = this.ownerKeyOf(t);
        const prev = byOwner.get(ok);
        if (prev === undefined || len < prev) byOwner.set(ok, len);
      }
      const dists = Array.from(byOwner.values()).sort((a, b) => a - b);
      const fairnessGap = dists.length >= 2 ? dists[1] - dists[0] : 0;
      const centerDist = dist(j.x, j.y, cx, cy);
      // Small deterministic-friendly jitter so repeated mazes don't always pick exact same pixel
      const score = fairnessGap * 1.25 + centerDist * 0.55 + Math.random() * 24;
      if (score < bestScore) {
        bestScore = score;
        bestPos = { x: j.x, y: j.y };
      }
    }
    return bestPos;
  }

  private pickNeutralJunction(preferCenter: boolean): Vec2 {
    const cx = this.maze.width / 2;
    const cy = this.maze.height / 2;
    const candidates = this.maze.junctions.filter((j) => {
      // Avoid overlapping existing checkpoints or chests or scheduled spawns
      const tooCloseCp = this.checkpoints.some((c) => dist(c.x, c.y, j.x, j.y) < 96);
      const tooCloseCh = this.chests.some((c) => dist(c.x, c.y, j.x, j.y) < 80);
      const tooCloseSched = this.scheduledSpawns.some((s) => dist(s.x, s.y, j.x, j.y) < 80);
      // Stay within current poison safe zone
      const inSafe =
        !this.poisonActive ||
        dist(j.x, j.y, this.poisonCenterX, this.poisonCenterY) < Math.max(80, this.poisonCurrentRadius - 40);
      return !tooCloseCp && !tooCloseCh && !tooCloseSched && inSafe;
    });

    const pool = candidates.length > 0 ? candidates : this.maze.junctions;
    if (preferCenter) {
      const sorted = [...pool].sort(
        (a, b) => distSq(a.x, a.y, cx, cy) - distSq(b.x, b.y, cx, cy),
      );
      const pick = sorted[Math.floor(Math.random() * Math.min(3, sorted.length))];
      return { x: pick.x, y: pick.y };
    }
    const pick = pool[Math.floor(Math.random() * pool.length)];
    return { x: pick.x, y: pick.y };
  }

  private scheduleNormalCheckpoint(spawnAt: number): void {
    const count = Math.random() < 0.45 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const pos = this.pickNeutralJunction(false);
      this.scheduledSpawns.push({ kind: 'normal', x: pos.x, y: pos.y, spawnAt });
    }
  }

  step(dt: number): void {
    if (this.finished) return;
    this.tickSeq++;
    this.elapsedSec += dt;

    // 1. Dynamic Events scheduling & spawning + arena cooldown timers
    this.arenaEvents.stepTimers(dt);
    for (const t of this.tanks) {
      t.teleportedThisTick = false;
    }
    this.updateDynamicEvents(dt);

    // 2. Update tanks (AI brain, movement, timers, shooting)
    for (const tank of this.tanks) {
      if (!tank.alive) continue;
      this.updateTankTimers(tank, dt);
      this.updateTankAI(tank, dt);
      this.updateTankMovement(tank, dt);
    }

    // Soft tank-to-tank separation
    this.resolveTankPairCollisions();

    // 2b. Update Overload Floor zones & Chain Energy Canisters
    this.updateOverloadZones(dt);
    this.updateEnergyCanisters(dt);

    // 3. Update bullets (continuous wall sweep, ricochet, magnetic curve, wall break, tank/turret hits)
    this.updateBullets(dt);

    // 3b. Update deployed engineering gadgets (proximity mines & mini turrets)
    this.updateMinesAndTurrets(dt);

    // 4. Update Checkpoints, Respec Chests & One-Time Tactical Pickup
    this.updateCheckpoints(dt);
    this.updateChests();
    this.updateTacticalPickups(dt);

    // 5. Update Poison Zone damage
    this.updatePoison(dt);

    // 6. Check win/end condition
    this.checkBattleEnd();
  }

  /**
   * Slow-motion visual linger after battle outcome is decided.
   * Advances residual bullets & slight winner momentum without changing combat state or scores.
   */
  stepPostBattle(dt: number): void {
    if (!this.finished) return;
    this.tickSeq++;
    const slowDt = dt * 0.24;

    for (const tank of this.tanks) {
      // Allow hit flash & barrel recoil to settle naturally while keeping elapsedSec frozen
      tank.lastHitTime -= dt;
      tank.lastFireTime -= dt;
      if (!tank.alive) continue;
      const coastSpeed = tank.stats.moveSpeed * 0.14;
      tank.x += Math.cos(tank.angle) * coastSpeed * slowDt;
      tank.y += Math.sin(tank.angle) * coastSpeed * slowDt;
      resolveCircleWalls(
        tank,
        GAME_CONSTANTS.TANK_RADIUS,
        WALL_HALF,
        this.maze.walls,
        this.destroyedWalls,
        this.maze.width,
        this.maze.height,
      );
    }

    const nextBullets: BulletEntity[] = [];
    for (const b of this.bullets) {
      b.age += slowDt;
      if (b.age > 6) continue;
      let remDt = slowDt;
      let alive = true;
      for (let stepIdx = 0; stepIdx < 2 && remDt > 1e-5 && alive; stepIdx++) {
        const dx = b.vx * remDt;
        const dy = b.vy * remDt;
        const wallHit = sweepBulletAgainstWalls(
          b.x,
          b.y,
          dx,
          dy,
          b.radius,
          WALL_HALF,
          this.maze.walls,
          this.destroyedWalls,
        );
        if (!wallHit) {
          b.x += dx;
          b.y += dy;
          break;
        }
        b.x = wallHit.x + wallHit.nx * 0.4;
        b.y = wallHit.y + wallHit.ny * 0.4;
        remDt *= 1 - wallHit.t;
        if (b.bounces >= b.maxBounces) {
          alive = false;
          break;
        }
        const dot = b.vx * wallHit.nx + b.vy * wallHit.ny;
        b.vx -= 2 * dot * wallHit.nx;
        b.vy -= 2 * dot * wallHit.ny;
        b.bounces++;
      }
      if (alive) nextBullets.push(b);
    }
    this.bullets = nextBullets;
  }

  private getGuaranteedUpcomingSpawns(): ScheduledSpawn[] {
    const activeNormal = this.checkpoints.filter((c) => c.kind === 'normal').length;
    let remainingNormalSlots = Math.max(0, 3 - activeNormal);
    const inWindow = this.scheduledSpawns
      .filter((s) => s.spawnAt - this.elapsedSec <= 3.0 && s.spawnAt > this.elapsedSec)
      .sort((a, b) => a.spawnAt - b.spawnAt);

    const guaranteed: ScheduledSpawn[] = [];
    for (const s of inWindow) {
      if (s.kind === 'normal') {
        if (remainingNormalSlots <= 0) continue;
        remainingNormalSlots--;
      }
      guaranteed.push(s);
    }
    return guaranteed;
  }

  private updateDynamicEvents(_dt: number): void {
    // Schedule Golden Checkpoint 3s ahead of schedule.goldenSec (keep public poisonCenter unchanged until spawn!)
    if (!this.goldenScheduled && this.elapsedSec >= Math.max(0, this.schedule.goldenSec - 3)) {
      this.goldenScheduled = true;
      const pos = this.pickFairGoldenJunction();
      this.scheduledSpawns.push({
        kind: 'golden',
        x: pos.x,
        y: pos.y,
        spawnAt: this.schedule.goldenSec,
      });
    }

    // Spawn any scheduled events whose time has arrived
    for (let i = this.scheduledSpawns.length - 1; i >= 0; i--) {
      const s = this.scheduledSpawns[i];
      if (this.elapsedSec >= s.spawnAt) {
        this.scheduledSpawns.splice(i, 1);
        if (s.kind === 'normal') {
          const activeNormal = this.checkpoints.filter((c) => c.kind === 'normal').length;
          if (activeNormal < 3) {
            this.checkpoints.push({
              id: this.nextEventId++,
              x: s.x,
              y: s.y,
              radius: GAME_CONSTANTS.CHECKPOINT_RADIUS,
              kind: 'normal',
              points: 1,
              progress: 0,
              capturingOwner: null,
              capturingTankId: null,
              capturingColor: null,
              graceTimer: 0,
              contested: false,
              teamBoosted: false,
            });
          }
        } else if (s.kind === 'golden') {
          // Reveal poison safe center only when Golden Checkpoint actually spawns
          this.poisonCenterX = s.x;
          this.poisonCenterY = s.y;
          this.checkpoints.push({
            id: this.nextEventId++,
            x: s.x,
            y: s.y,
            radius: GAME_CONSTANTS.GOLDEN_CHECKPOINT_RADIUS,
            kind: 'golden',
            points: 2,
            progress: 0,
            capturingOwner: null,
            capturingTankId: null,
            capturingColor: null,
            graceTimer: 0,
            contested: false,
            teamBoosted: false,
          });
          this.addFeed('黄金打卡点（+2点）已刷新于战场中心！', '#D97706', {
            kind: 'golden_spawn',
          });
        } else if (s.kind === 'chest') {
          this.chests.push({
            id: this.nextEventId++,
            x: s.x,
            y: s.y,
            radius: GAME_CONSTANTS.RESPEC_CHEST_RADIUS,
          });
          this.addFeed('洗点宝箱已投放！触碰即可获得洗点券', '#9333EA', {
            kind: 'chest',
          });
        }
      }
    }

    // Schedule next wave of normal checkpoints 3s ahead of time only if a slot is available
    if (this.elapsedSec >= this.nextNormalCpTime && this.elapsedSec < GAME_CONSTANTS.MAX_BATTLE_SEC - 10) {
      const activeNormal = this.checkpoints.filter((c) => c.kind === 'normal').length;
      const pendingNormal = this.scheduledSpawns.filter((s) => s.kind === 'normal').length;
      if (activeNormal + pendingNormal < 3) {
        const interval =
          GAME_CONSTANTS.CHECKPOINT_INTERVAL_MIN +
          Math.random() *
            (GAME_CONSTANTS.CHECKPOINT_INTERVAL_MAX - GAME_CONSTANTS.CHECKPOINT_INTERVAL_MIN);
        let spawnAt = Math.max(this.elapsedSec + 3.0, this.nextNormalCpTime + interval);
        // On accelerated late schedules, keep normal checkpoints clear of ±3s around Golden Checkpoint
        if (
          this.schedule.tier !== 'standard' &&
          Math.abs(spawnAt - this.schedule.goldenSec) <= 3.0
        ) {
          spawnAt = this.schedule.goldenSec + 4.0;
        }
        this.nextNormalCpTime = spawnAt;
        this.scheduleNormalCheckpoint(spawnAt);
      } else {
        // Re-check soon once a checkpoint gets captured instead of creating ghost scheduled spawns
        this.nextNormalCpTime = this.elapsedSec + 1.0;
      }
    }

    // Anti-stagnation detector: if >= 8.5s pass without any fire, hit, or active capture,
    // pull poison shrink forward smoothly to eliminate dead-air lulls without cutting short active fights
    if (
      !this.poisonActive &&
      this.elapsedSec >= 9.0 &&
      this.elapsedSec - this.lastCombatOrCapSec >= 8.5
    ) {
      const targetStart = this.elapsedSec + 2.5;
      if (targetStart < this.effectivePoisonStartSec) {
        this.effectivePoisonStartSec = targetStart;
      }
    }

    // Poison Zone expansion/shrink (uses dynamic effectivePoisonStartSec)
    if (this.elapsedSec >= this.effectivePoisonStartSec) {
      if (!this.poisonActive) {
        this.poisonActive = true;
        this.addFeed('毒圈开始收缩！速向安全区中心靠拢', '#16A34A', { kind: 'poison' });
      }
      const pElapsed = this.elapsedSec - this.effectivePoisonStartSec;
      const lullBoost = this.elapsedSec - this.lastCombatOrCapSec >= 6.5 ? 1.25 : 1.0;
      const rapidBoost = this.mutators.has('rapid_poison') ? 1.3 : 1.0;
      const shrinkProgress = clamp((pElapsed * lullBoost * rapidBoost) / 30, 0, 1);
      this.poisonCurrentRadius = this.poisonMaxRadius * (1 - shrinkProgress);
      if (pElapsed < 10) this.poisonDps = 8;
      else if (pElapsed < 20) this.poisonDps = 15;
      else this.poisonDps = 25;
    }
  }

  private updateTankTimers(tank: TankEntity, dt: number): void {
    if (tank.fireCooldown > 0) tank.fireCooldown = Math.max(0, tank.fireCooldown - dt);
    if (tank.invulnTimer > 0) tank.invulnTimer = Math.max(0, tank.invulnTimer - dt);
    if (tank.frenzyTimer > 0) tank.frenzyTimer = Math.max(0, tank.frenzyTimer - dt);
    if (tank.frenzyPendingTimer > 0) {
      tank.frenzyPendingTimer = Math.max(0, tank.frenzyPendingTimer - dt);
    }
    if (tank.dashCooldown > 0) tank.dashCooldown = Math.max(0, tank.dashCooldown - dt);
    if (tank.dashTimer > 0) tank.dashTimer = Math.max(0, tank.dashTimer - dt);
    if (tank.phantomCooldown > 0) tank.phantomCooldown = Math.max(0, tank.phantomCooldown - dt);
    if (tank.slowTimer > 0) {
      tank.slowTimer = Math.max(0, tank.slowTimer - dt);
      if (tank.slowTimer === 0) tank.slowFactor = 0;
    }
    if (tank.reloadSlowTimer > 0) tank.reloadSlowTimer = Math.max(0, tank.reloadSlowTimer - dt);
    if (tank.silenceTimer > 0) tank.silenceTimer = Math.max(0, tank.silenceTimer - dt);
    if (tank.disruptCooldown > 0) tank.disruptCooldown = Math.max(0, tank.disruptCooldown - dt);
    if (tank.tempShieldTimer > 0) {
      tank.tempShieldTimer = Math.max(0, tank.tempShieldTimer - dt);
      if (tank.tempShieldTimer === 0) tank.tempShield = 0;
    }
    if (tank.resupplyBuffTimer > 0) {
      tank.resupplyBuffTimer = Math.max(0, tank.resupplyBuffTimer - dt);
    }
    if (tank.lastStandSurgeTimer > 0) {
      tank.lastStandSurgeTimer = Math.max(0, tank.lastStandSurgeTimer - dt);
    }

    // Tactical Module: emergency_repair (once per round: <55% HP and out of damage for 2.5s -> +22 HP)
    if (
      tank.tacticalModule === 'emergency_repair' &&
      !tank.tacticalModuleConsumed &&
      tank.hp < tank.maxHp * 0.55 &&
      this.elapsedSec - tank.lastDamageTime >= 2.5
    ) {
      tank.tacticalModuleConsumed = true;
      const { hpGained } = this.healTank(tank, 22, false);
      if (hpGained > 0.5) {
        this.emitVfx('lifesteal', tank.x, tank.y, {
          color: '#16A34A',
          text: `应急维修 +${Math.round(hpGained)}`,
          actorId: tank.id,
          subKind: 'hp_heal',
        });
      }
    }

    // Tactical Module: last_stand_surge (underdog, once per round: <35% HP -> 2.5s +25% speed + 1 ammo)
    if (
      tank.tacticalModule === 'last_stand_surge' &&
      !tank.tacticalModuleConsumed &&
      tank.hp < tank.maxHp * 0.35
    ) {
      tank.tacticalModuleConsumed = true;
      tank.lastStandSurgeTimer = 2.5;
      if (tank.ammo < tank.maxAmmo) {
        tank.ammo = Math.min(tank.maxAmmo, tank.ammo + 1);
      }
      this.emitVfx('dash', tank.x, tank.y, {
        color: '#DC2626',
        text: '最后一搏!',
        actorId: tank.id,
      });
    }
    if (tank.commanderOrderTimer > 0) {
      tank.commanderOrderTimer = Math.max(0, tank.commanderOrderTimer - dt);
      if (tank.commanderOrderTimer <= 0) {
        tank.commanderFocusTargetId = null;
      }
    }
    if (tank.pulseCoreTimer > 0) {
      tank.pulseCoreTimer = Math.max(0, tank.pulseCoreTimer - dt);
      if (tank.pulseCoreTimer > 0) {
        const threatFound = this.bullets.some(
          (b) =>
            !b.removed &&
            b.ownerId !== tank.id &&
            !(this.mode === 'team' && b.teamId !== null && b.teamId === tank.teamId) &&
            dist(tank.x, tank.y, b.x, b.y) <= TACTICAL_PICKUP_CONSTANTS.PULSE_THREAT_RADIUS,
        );
        if (threatFound) {
          tank.pulseCoreTimer = 0;
          let cleared = 0;
          for (const b of this.bullets) {
            if (b.removed || b.ownerId === tank.id) continue;
            if (this.mode === 'team' && b.teamId !== null && b.teamId === tank.teamId) continue;
            if (dist(tank.x, tank.y, b.x, b.y) <= TACTICAL_PICKUP_CONSTANTS.PULSE_CLEAR_RADIUS) {
              b.removed = true;
              cleared++;
            }
          }
          this.emitVfx('pulse_clear', tank.x, tank.y, {
            radius: TACTICAL_PICKUP_CONSTANTS.PULSE_CLEAR_RADIUS,
            color: '#7C3AED',
            text: cleared > 0 ? `脉冲清弹×${cleared}` : '脉冲护体',
            actorId: tank.id,
          });
        }
      }
    }

    // EMP 9: overload_pulse (every 8s emit EMP pulse if enemy or enemy bullet nearby)
    if (tank.stats.badges.has('overload_pulse')) {
      if (tank.empPulseCooldown > 0) {
        tank.empPulseCooldown = Math.max(0, tank.empPulseCooldown - dt);
      }
      if (tank.empPulseCooldown <= 0) {
        const empRadius = 115;
        const nearbyEnemies = this.tanks.filter(
          (o) => o.alive && !this.areAllies(tank, o) && dist(tank.x, tank.y, o.x, o.y) <= empRadius,
        );
        const nearbyBullets = this.bullets
          .filter(
            (b) =>
              !b.removed &&
              b.ownerId !== tank.id &&
              !(this.mode === 'team' && b.teamId !== null && b.teamId === tank.teamId) &&
              dist(tank.x, tank.y, b.x, b.y) <= empRadius,
          )
          .sort((a, b) => distSq(tank.x, tank.y, a.x, a.y) - distSq(tank.x, tank.y, b.x, b.y));

        if (nearbyEnemies.length > 0 || nearbyBullets.length > 0) {
          tank.empPulseCooldown = this.tuning?.pulseCooldown ?? 8.0;
          const clearedCount = Math.min(2, nearbyBullets.length);
          tank.badgeMetrics.empSilenced += nearbyEnemies.length;
          tank.badgeMetrics.empBulletsCleared += clearedCount;
          this.recordPublicClue(tank.id, '过载EMP');
          for (const enemy of nearbyEnemies) {
            const dur = 0.8 * (1 - enemy.stats.debuffResist);
            enemy.silenceTimer = Math.max(enemy.silenceTimer, dur);
            enemy.recentDamagers.set(tank.id, this.elapsedSec);
          }
          for (let i = 0; i < clearedCount; i++) {
            nearbyBullets[i].removed = true;
          }
          const empParts: string[] = [];
          if (nearbyEnemies.length > 0) empParts.push(`哑火${nearbyEnemies.length}`);
          if (clearedCount > 0) empParts.push(`清弹${clearedCount}`);
          this.emitVfx('emp_pulse', tank.x, tank.y, {
            radius: empRadius,
            color: '#06B6D4',
            text: empParts.length > 0 ? `EMP ${empParts.join('·')}` : 'EMP 脉冲!',
            actorId: tank.id,
            subKind: 'emp_overload',
          });
        }
      }
    }

    // Engineering 3: proximity_mine (every 9s * cdMult lay a mine; prefer >=3-exit intersections with 1.8s grace)
    if (tank.stats.badges.has('proximity_mine')) {
      tank.mineCooldown -= dt;
      const atJunction = this.pathfinder.getCellExitCount(tank.x, tank.y) >= 3;
      if (tank.mineCooldown <= 0 && (atJunction || tank.mineCooldown <= -1.8)) {
        const ownMines = this.mines.filter((m) => m.ownerId === tank.id);
        if (ownMines.length >= 2) {
          const oldest = ownMines[0];
          const idx = this.mines.indexOf(oldest);
          if (idx >= 0) this.mines.splice(idx, 1);
        }
        this.mines.push({
          id: this.nextEventId++,
          ownerId: tank.id,
          teamId: tank.teamId,
          color: tank.color,
          x: tank.x,
          y: tank.y,
          radius: 13,
          armTimer: 1.0,
          damage: 26 * tank.stats.gadgetPowerMult,
        });
        tank.mineCooldown = 9.0 * tank.stats.gadgetCdMult;
      }
    }

    // Engineering 6: orbit_shield (every 8s * cdMult recharge orbiting energy shield)
    if (tank.stats.badges.has('orbit_shield')) {
      tank.orbitShieldAngle = normalizeAngle(tank.orbitShieldAngle + 2.6 * dt);
      if (!tank.orbitShieldReady) {
        tank.orbitShieldCooldown -= dt;
        if (tank.orbitShieldCooldown <= 0) {
          tank.orbitShieldReady = true;
        }
      }
    }

    // Engineering 9: mini_turret (deploy 1 auto turret at a >=3-exit intersection when possible; 1.8s grace)
    if (tank.stats.badges.has('mini_turret')) {
      const hasTurret = this.turrets.some((tr) => tr.ownerId === tank.id);
      if (!hasTurret) {
        tank.turretCooldown -= dt;
        const atJunction = this.pathfinder.getCellExitCount(tank.x, tank.y) >= 3;
        if (tank.turretCooldown <= 0 && (atJunction || tank.turretCooldown <= -1.8)) {
          const maxHp = Math.round(GAME_CONSTANTS.MINI_TURRET_BASE_HP * tank.stats.gadgetPowerMult);
          const maxLife = GAME_CONSTANTS.MINI_TURRET_LIFETIME_SEC;
          this.turrets.push({
            id: this.nextEventId++,
            ownerId: tank.id,
            teamId: tank.teamId,
            color: tank.color,
            x: tank.x,
            y: tank.y,
            radius: 11,
            turretAngle: tank.turretAngle,
            hp: maxHp,
            maxHp,
            fireCooldown: 0.5,
            damage: (this.tuning?.turretDamage ?? 13) * tank.stats.gadgetPowerMult,
            lifeRemaining: maxLife,
            maxLife,
          });
          this.emitVfx('turret_deploy', tank.x, tank.y, {
            color: tank.color,
            text: atJunction ? '路口部署哨戒' : '部署哨戒炮',
            actorId: tank.id,
          });
          this.recordPublicClue(tank.id, '迷你哨戒');
          tank.turretCooldown = 14.0 * tank.stats.gadgetCdMult;
        }
      }
    }

    // Reload ammo (frenzy_reaper doubles reload speed; emergency_resupply +35%; direct_calibrator first-shot +20%; disrupt_shock -25%)
    if (tank.ammo < tank.maxAmmo) {
      let reloadRate = tank.frenzyTimer > 0 ? 2.0 : 1.0;
      if (tank.resupplyBuffTimer > 0) {
        reloadRate /= TACTICAL_PICKUP_CONSTANTS.RESUPPLY_RELOAD_MULT;
      }
      if (
        tank.tacticalModule === 'direct_calibrator' &&
        !tank.tacticalModuleConsumed &&
        this.arenaRuleId === 'absorber_walls' &&
        tank.shotCounter === 1
      ) {
        reloadRate *= 1.2;
      }
      if (tank.reloadSlowTimer > 0) reloadRate *= 0.75;
      tank.reloadTimer += dt * reloadRate;
      if (tank.reloadTimer >= tank.stats.reloadInterval) {
        tank.reloadTimer -= tank.stats.reloadInterval;
        tank.ammo++;
        if (tank.ammo >= tank.maxAmmo) tank.reloadTimer = 0;
      }
    } else {
      tank.reloadTimer = 0;
    }

    // Pending double_burst follow-up shot (single focused shell using live turretAngle; cancelled if silenced)
    if (tank.pendingBurstTimer > 0) {
      tank.pendingBurstTimer -= dt;
      if (tank.pendingBurstTimer <= 0) {
        if (tank.silenceTimer <= 0) {
          this.spawnProjectileVolley(tank, tank.turretAngle, false, true);
        }
      }
    }

    // Armor 6: regen_shield (out of damage 4s -> +6 HP/s)
    if (
      tank.stats.badges.has('regen_shield') &&
      this.elapsedSec - tank.lastDamageTime >= 4.0 &&
      tank.hp < tank.maxHp
    ) {
      tank.hp = Math.min(tank.maxHp, tank.hp + (this.tuning?.regenPerSec ?? 6) * dt);
    }

    // Tactics 6: optical_camo (stationary or inside checkpoint -> cloaked)
    const speed = Math.hypot(tank.vx, tank.vy);
    if (speed < 15) tank.stationaryTime += dt;
    else tank.stationaryTime = 0;

    const insideCp = this.checkpoints.some(
      (cp) => dist(tank.x, tank.y, cp.x, cp.y) <= cp.radius + 4,
    );
    tank.cloaked =
      tank.stats.badges.has('optical_camo') && (tank.stationaryTime >= 0.55 || insideCp);

    // Mobility 9: phantom_step (-20% hitbox when moving near full speed)
    tank.effectiveRadius =
      tank.stats.badges.has('phantom_step') && speed >= tank.stats.moveSpeed * 0.72
        ? GAME_CONSTANTS.TANK_RADIUS * 0.8
        : GAME_CONSTANTS.TANK_RADIUS;
  }

  private getVisibleEnemies(tank: TankEntity): {
    enemies: TankEntity[];
    losCache: Map<string, boolean>;
  } {
    const baseVision = tank.stats.visionRange;
    const enemies: TankEntity[] = [];
    const losCache = new Map<string, boolean>();

    for (const other of this.tanks) {
      if (!other.alive || this.areAllies(tank, other)) continue;
      const d = dist(tank.x, tank.y, other.x, other.y);
      const losVision = other.cloaked ? baseVision * 0.5 : baseVision * 1.12;
      const radarVision = other.cloaked ? baseVision * 0.35 : baseVision * 0.78;
      const latePoisonReveal =
        !other.cloaked && this.poisonActive && this.poisonCurrentRadius < 210;

      // Fast distance upper-bound reject before running expensive wall LOS raycast
      if (!latePoisonReveal && d > losVision) {
        continue;
      }

      if (latePoisonReveal || d <= radarVision) {
        enemies.push(other);
        tank.lastSeenEnemies.set(other.id, { x: other.x, y: other.y, time: this.elapsedSec });
        continue;
      }

      // Only run LOS check when enemy falls between radarVision and losVision
      const hasLos = hasLineOfSight(
        tank.x,
        tank.y,
        other.x,
        other.y,
        this.maze.walls,
        this.destroyedWalls,
        WALL_HALF,
      );
      losCache.set(other.id, hasLos);
      if (hasLos) {
        enemies.push(other);
        tank.lastSeenEnemies.set(other.id, { x: other.x, y: other.y, time: this.elapsedSec });
      }
    }

    // Prune stale or dead enemy memories (> 3.5s)
    for (const [id, mem] of tank.lastSeenEnemies.entries()) {
      const target = this.tankById.get(id);
      if (!target || !target.alive || this.elapsedSec - mem.time > 3.5) {
        tank.lastSeenEnemies.delete(id);
      }
    }

    return { enemies, losCache };
  }

  /**
   * Terrain-aware tactical retreat / kite position selector.
   * Picks an actually reachable junction/neighbor cell away from the threat instead of
   * blindly projecting through walls (which used to make A* loop back toward the enemy).
   */
  private pickTacticalRetreatPos(
    tank: TankEntity,
    threat: Vec2,
    preferCover: boolean,
    idealDist = 185,
  ): Vec2 {
    const fromThreatX = tank.x - threat.x;
    const fromThreatY = tank.y - threat.y;
    const fromLen = Math.hypot(fromThreatX, fromThreatY) || 1;
    const awayNx = fromThreatX / fromLen;
    const awayNy = fromThreatY / fromLen;

    let bestPos: Vec2 = { x: this.poisonCenterX, y: this.poisonCenterY };
    let bestScore = -Infinity;

    for (const j of this.maze.junctions) {
      const dSelf = dist(tank.x, tank.y, j.x, j.y);
      if (dSelf < 48 || dSelf > 260) continue;

      const dThreat = dist(j.x, j.y, threat.x, threat.y);
      const dSafe = dist(j.x, j.y, this.poisonCenterX, this.poisonCenterY);
      const safeLimit = Math.max(60, this.poisonCurrentRadius - 35);

      let score = 0;
      if (this.poisonActive && dSafe > safeLimit) {
        score -= 700 + (dSafe - safeLimit) * 3;
      } else if (this.elapsedSec >= this.schedule.poisonStartSec - 8 && dSafe > safeLimit) {
        score -= 220;
      }

      // Reward moving away from threat (avoid picking cells behind a wall that route past the enemy)
      const stepDot = ((j.x - tank.x) * awayNx + (j.y - tank.y) * awayNy) / dSelf;
      score += stepDot * 140;

      if (preferCover) {
        score += Math.min(dThreat, 320) * 0.9;
        if (!hasLineOfSight(j.x, j.y, threat.x, threat.y, this.maze.walls, this.destroyedWalls, WALL_HALF)) {
          score += 170;
        }
      } else {
        // Kite / Ricochet: prefer staying near idealDist from threat
        score -= Math.abs(dThreat - idealDist) * 1.1;
      }

      // Mild preference for multi-exit cells to avoid dead ends without pulling kiting tanks onto center hubs
      score += this.pathfinder.getCellExitCount(j.x, j.y) * 8;
      // Avoid retreating into active charging/warning overload zones
      const hazardCost = this.pathfinder.getCellHazardCost(j.x, j.y);
      if (hazardCost > 0) {
        score -= hazardCost * 70;
      }

      score -= dSelf * 0.35;

      if (score > bestScore) {
        bestScore = score;
        bestPos = { x: j.x, y: j.y };
      }
    }

    return bestPos;
  }

  private pickOverloadEscapePos(tank: TankEntity, zone: OverloadZoneEntity): Vec2 {
    const safeLimit = Math.max(65, this.poisonCurrentRadius - 35);
    let bestPos: Vec2 = { x: this.poisonCenterX, y: this.poisonCenterY };
    let bestScore = -Infinity;
    for (const j of this.maze.junctions) {
      const dZone = dist(j.x, j.y, zone.x, zone.y);
      if (dZone <= zone.radius + GAME_CONSTANTS.TANK_RADIUS + 18) continue;
      const dSelf = dist(tank.x, tank.y, j.x, j.y);
      if (dSelf > 220) continue;
      let score = 200 - dSelf * 0.9 + this.pathfinder.getCellExitCount(j.x, j.y) * 20;
      const dSafe = dist(j.x, j.y, this.poisonCenterX, this.poisonCenterY);
      if (this.poisonActive && dSafe > safeLimit) {
        score -= 700 + (dSafe - safeLimit) * 3;
      }
      const otherHazard = this.pathfinder.getCellHazardCost(j.x, j.y);
      if (otherHazard > 0) score -= otherHazard * 80;
      if (score > bestScore) {
        bestScore = score;
        bestPos = { x: j.x, y: j.y };
      }
    }
    return bestPos;
  }

  private pickRicochetCornerPos(tank: TankEntity, enemy: TankEntity): Vec2 | null {
    const safeLimit = Math.max(65, this.poisonCurrentRadius - 35);
    const candidates = this.maze.junctions
      .filter((j) => {
        const dSelf = dist(tank.x, tank.y, j.x, j.y);
        if (dSelf < 24 || dSelf > 210) return false;
        const dEnemy = dist(j.x, j.y, enemy.x, enemy.y);
        if (dEnemy < 85 || dEnemy > 280) return false;
        if (this.poisonActive && dist(j.x, j.y, this.poisonCenterX, this.poisonCenterY) > safeLimit) {
          return false;
        }
        if (this.pathfinder.getCellHazardCost(j.x, j.y) >= 2.0) {
          return false;
        }
        return !hasLineOfSight(j.x, j.y, enemy.x, enemy.y, this.maze.walls, this.destroyedWalls, WALL_HALF);
      })
      .sort((a, b) => distSq(tank.x, tank.y, a.x, a.y) - distSq(tank.x, tank.y, b.x, b.y))
      .slice(0, 5);

    const immuneToSelf = tank.stats.badges.has('blast_liner');
    const maxBounces = Math.min(tank.stats.maxBounces, 2);
    const verifyTargets: RicochetTarget[] = [
      {
        id: enemy.id,
        x: enemy.x,
        y: enemy.y,
        radius: enemy.effectiveRadius + 2,
        isEnemy: true,
        isSelf: false,
      },
      {
        id: tank.id,
        x: tank.x,
        y: tank.y,
        radius: tank.effectiveRadius + 2,
        isEnemy: false,
        isSelf: true,
      },
    ];

    for (const j of candidates) {
      const bankAngles = findAnalyticalRicochetAngles(
        j.x,
        j.y,
        enemy.x,
        enemy.y,
        360,
        this.maze.walls,
        this.destroyedWalls,
        false,
        this.absorberWalls,
      );
      for (let i = 0; i < bankAngles.length && i < 6; i++) {
        const res = traceRicochetShot(
          j.x,
          j.y,
          bankAngles[i],
          maxBounces,
          380,
          GAME_CONSTANTS.BULLET_RADIUS,
          WALL_HALF,
          this.maze.walls,
          this.destroyedWalls,
          verifyTargets,
          immuneToSelf,
          this.absorberWalls,
        );
        if (res.hitsEnemyId === enemy.id && !res.hitsSelf && res.bouncesUsed >= 1) {
          return { x: j.x, y: j.y };
        }
      }
    }
    return null;
  }

  private pickPatrolPoint(tank: TankEntity): Vec2 {
    const safeLimit = Math.max(85, this.poisonCurrentRadius - 45);
    const candidates = this.maze.junctions.filter((j) => {
      const dSelf = dist(tank.x, tank.y, j.x, j.y);
      if (dSelf < 110) return false;
      if (
        (this.poisonActive || this.elapsedSec >= this.schedule.poisonStartSec - 8) &&
        dist(j.x, j.y, this.poisonCenterX, this.poisonCenterY) > safeLimit
      ) {
        return false;
      }
      return true;
    });
    const pool = candidates.length > 0 ? candidates : this.maze.junctions;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    return { x: pick.x, y: pick.y };
  }

  private selectTargetEnemy(
    tank: TankEntity,
    enemies: TankEntity[],
    losCache: Map<string, boolean>,
  ): TankEntity | null {
    if (enemies.length === 0) return null;
    const prio = tank.strategy.targetPriority;
    let best: TankEntity | null = null;
    let bestScore = -Infinity;

    for (const e of enemies) {
      const d = dist(tank.x, tank.y, e.x, e.y);
      let score = -d * 0.6;
      const isCapping = this.checkpoints.some((cp) => dist(e.x, e.y, cp.x, cp.y) <= cp.radius + 8);
      if (prio === 'low_hp') {
        score += (1 - e.hp / e.maxHp) * 420;
      } else if (prio === 'capturing') {
        if (isCapping) score += 520;
      } else if (prio === 'bounty') {
        if (this.bountyTargetId && !this.bountyClaimed && e.id === this.bountyTargetId && d <= 260) {
          score += 380;
        } else {
          score += (1 - e.hp / e.maxHp) * 180 - d * 0.35;
        }
      } else {
        // nearest
        score -= d * 0.5;
      }
      // Mild general incentive to challenge visible leader bounty within reasonable distance
      if (
        prio !== 'bounty' &&
        this.bountyTargetId &&
        !this.bountyClaimed &&
        e.id === this.bountyTargetId &&
        d <= 220
      ) {
        score += 65;
      }
      // High-tier AI actively prioritizes interrupting enemies capturing checkpoints
      if (isCapping) {
        score += AI_DIFFICULTY_META[tank.aiDifficulty].interruptCapBonus;
      }
      let hasLos = losCache.get(e.id);
      if (hasLos === undefined) {
        hasLos = hasLineOfSight(
          tank.x,
          tank.y,
          e.x,
          e.y,
          this.maze.walls,
          this.destroyedWalls,
          WALL_HALF,
        );
        losCache.set(e.id, hasLos);
      }
      if (hasLos) {
        score += 120;
      }
      // Kite stance & ultra counterplay: de-prioritize invulnerable Bastion shells when another target exists
      if (e.invulnTimer > 0 && (tank.strategy.engageStance === 'kite' || tank.aiDifficulty === 'ultra')) {
        score -= tank.aiDifficulty === 'ultra' ? 280 : 260;
      }
      // Ultra situational judgment (public info only):
      if (tank.aiDifficulty === 'ultra') {
        const activeCanisters = this.arenaEvents.getCanistersSnap();
        if (activeCanisters && activeCanisters.some((c) => dist(e.x, e.y, c.x, c.y) <= 88)) {
          score += 135;
        }
        if (
          this.overloadZones.some(
            (oz) =>
              (oz.phase === 'charging' || oz.phase === 'warning') &&
              dist(e.x, e.y, oz.x, oz.y) <= oz.radius + 12,
          )
        ) {
          score += 110;
        }
        if (this.mode === 'team' && enemies.length > 1 && e.hp / e.maxHp < 0.45) {
          const allyCloserPursuing = this.tanks.some(
            (ally) =>
              ally.alive &&
              ally.id !== tank.id &&
              this.areAllies(tank, ally) &&
              dist(ally.x, ally.y, e.x, e.y) < Math.min(115, d - 18),
          );
          if (allyCloserPursuing) {
            score -= 145;
          }
        }
      }
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  requestCommanderOrder(playerId: string): { ok: boolean; reason?: string } {
    if (this.finished) return { ok: false, reason: '本轮战斗已结束' };
    const tank = this.tankById.get(playerId);
    if (!tank) return { ok: false, reason: '未参与本轮战斗' };
    if (!tank.alive) return { ok: false, reason: '战车已阵亡，无法下达指令' };
    if (!tank.commanderAllowManual) {
      return { ok: false, reason: '本房间已设为仅自动触发指挥官底牌' };
    }
    if (tank.commanderOrderUsed || tank.pendingManualOrder) {
      return { ok: false, reason: '本轮指挥官底牌已使用' };
    }
    tank.pendingManualOrder = true;
    // Apply smoothly in the next AI macro decision window (<= 80ms)
    tank.macroTimer = Math.min(tank.macroTimer, 0.08);
    return { ok: true };
  }

  getCommanderOrderState(playerId: string): CommanderOrderRuntimeSnap | undefined {
    const tank = this.tankById.get(playerId);
    if (!tank) return undefined;
    return {
      orderId: tank.commanderOrderId,
      autoTrigger: tank.commanderAutoTrigger,
      used: tank.commanderOrderUsed || tank.pendingManualOrder,
      activeRemainingSec: Math.round(tank.commanderOrderTimer * 10) / 10,
      triggeredBy: tank.commanderOrderTriggeredBy,
      canManualTrigger:
        !this.finished &&
        tank.alive &&
        tank.commanderAllowManual &&
        !tank.commanderOrderUsed &&
        !tank.pendingManualOrder,
    };
  }

  getTankPositionFor(playerId: string): { x: number; y: number; alive: boolean } | undefined {
    const tank = this.tankById.get(playerId);
    if (!tank) return undefined;
    return {
      x: Math.round(tank.x * 10) / 10,
      y: Math.round(tank.y * 10) / 10,
      alive: tank.alive,
    };
  }

  private shouldAutoTriggerCommanderOrder(
    tank: TankEntity,
    visibleEnemies: TankEntity[],
    primaryEnemy: TankEntity | null,
  ): boolean {
    const hpRatio = tank.hp / Math.max(1, tank.maxHp);
    if (tank.commanderOrderId === 'emergency_retreat') {
      if (hpRatio <= 0.35 && visibleEnemies.length > 0) return true;
      if (hpRatio <= 0.65 && this.overloadZones.length > 0) {
        for (const oz of this.overloadZones) {
          if (dist(tank.x, tank.y, oz.x, oz.y) <= oz.radius + tank.effectiveRadius * 0.5) {
            if (
              oz.phase === 'warning' ||
              (oz.phase === 'charging' && OVERLOAD_ZONE_CONSTANTS.DWELL_SEC - oz.dwellSec <= 0.6)
            ) {
              return true;
            }
          }
        }
      }
      return false;
    }

    if (tank.commanderOrderId === 'all_out_contest') {
      if (hpRatio <= 0.3) return false;
      const activePickup = this.tacticalPickups.getActivePickup();
      if (activePickup && dist(tank.x, tank.y, activePickup.x, activePickup.y) <= 260) {
        return true;
      }
      for (const cp of this.checkpoints) {
        if (cp.kind === 'golden' && dist(tank.x, tank.y, cp.x, cp.y) <= 220) {
          return true;
        }
      }
      return false;
    }

    if (tank.commanderOrderId === 'focus_fire') {
      if (tank.ammo < 1 || !primaryEnemy) return false;
      const d = dist(tank.x, tank.y, primaryEnemy.x, primaryEnemy.y);
      if (d > 210) return false;
      const enemyLowHp = primaryEnemy.hp / Math.max(1, primaryEnemy.maxHp) <= 0.45;
      const enemyCapping = this.checkpoints.some(
        (cp) => dist(primaryEnemy.x, primaryEnemy.y, cp.x, cp.y) <= cp.radius + 8,
      );
      return enemyLowHp || enemyCapping;
    }

    return false;
  }

  private activateCommanderOrder(
    tank: TankEntity,
    triggeredBy: 'manual' | 'auto',
    visibleEnemies: TankEntity[],
    primaryEnemy: TankEntity | null,
  ): void {
    tank.commanderOrderUsed = true;
    tank.pendingManualOrder = false;
    tank.commanderOrderTimer = COMMANDER_ORDER_DURATION_SEC;
    tank.commanderOrderTriggeredBy = triggeredBy;

    if (tank.commanderOrderId === 'focus_fire') {
      let bestFocus: TankEntity | null = primaryEnemy;
      if (!bestFocus && visibleEnemies.length > 0) {
        bestFocus = [...visibleEnemies].sort(
          (a, b) => a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp),
        )[0];
      }
      tank.commanderFocusTargetId = bestFocus ? bestFocus.id : null;
    } else {
      tank.commanderFocusTargetId = null;
    }

    const meta = COMMANDER_ORDER_META[tank.commanderOrderId];
    this.emitVfx('commander_order', tank.x, tank.y, {
      radius: 42,
      color: meta.color,
      text: `指令·${meta.name}`,
      actorId: tank.id,
    });
    this.addFeed(
      `${tank.name} ${triggeredBy === 'manual' ? '下达' : '自动启动'}【${meta.name}】`,
      meta.color,
      {
        kind: 'order',
        actorId: tank.id,
      },
    );
  }

  private updateTankAI(tank: TankEntity, dt: number): void {
    const isLowHp = tank.hp / tank.maxHp < 0.3;
    const lowReaction = tank.strategy.lowHpReaction;
    const goal = tank.strategy.primaryGoal;
    const stance = tank.strategy.engageStance;

    const { enemies: visibleEnemies, losCache } = this.getVisibleEnemies(tank);
    let primaryEnemy = this.selectTargetEnemy(tank, visibleEnemies, losCache);
    if (tank.commanderOrderTimer > 0 && tank.commanderOrderId === 'focus_fire') {
      const locked = tank.commanderFocusTargetId
        ? visibleEnemies.find((e) => e.id === tank.commanderFocusTargetId) ?? null
        : null;
      if (locked) {
        primaryEnemy = locked;
      } else if (primaryEnemy) {
        tank.commanderFocusTargetId = primaryEnemy.id;
      }
    }
    tank.targetEnemyId = primaryEnemy ? primaryEnemy.id : null;

    // Recent memory of a last-seen enemy (for tactical investigation without omniscient wallhack)
    let recentMemPos: Vec2 | null = null;
    if (!primaryEnemy && tank.lastSeenEnemies.size > 0) {
      let freshestTime = -1;
      for (const mem of tank.lastSeenEnemies.values()) {
        if (mem.time > freshestTime) {
          freshestTime = mem.time;
          recentMemPos = { x: mem.x, y: mem.y };
        }
      }
    }

    // 1. Macro Layer: frequency scales by AI difficulty tier
    tank.macroTimer -= dt;
    if (tank.macroTimer <= 0) {
      const baseMacro = AI_DIFFICULTY_META[tank.aiDifficulty].macroInterval;
      tank.macroTimer = baseMacro * (0.88 + Math.random() * 0.24);

      if (!tank.commanderOrderUsed && !this.finished) {
        if (tank.pendingManualOrder) {
          this.activateCommanderOrder(tank, 'manual', visibleEnemies, primaryEnemy);
        } else if (
          tank.commanderAutoTrigger &&
          this.elapsedSec >= 1.5 &&
          this.shouldAutoTriggerCommanderOrder(tank, visibleEnemies, primaryEnemy)
        ) {
          this.activateCommanderOrder(tank, 'auto', visibleEnemies, primaryEnemy);
        }
      }

      const activeOrder: CommanderOrderId | null =
        tank.commanderOrderTimer > 0 ? tank.commanderOrderId : null;
      if (activeOrder === 'focus_fire' && tank.commanderFocusTargetId) {
        const locked = visibleEnemies.find((e) => e.id === tank.commanderFocusTargetId);
        if (locked) {
          primaryEnemy = locked;
          tank.targetEnemyId = locked.id;
        }
      }

      interface MacroOption {
        pos: Vec2;
        score: number;
        intent?: string;
      }
      const options: MacroOption[] = [];
      const riskWeight =
        isLowHp && lowReaction === 'survive'
          ? 1.8
          : isLowHp && (lowReaction === 'berserk' || lowReaction === 'suicide_cap')
            ? 0.25
            : stance === 'stealth'
              ? 1.4
              : stance === 'rush'
                ? 0.7
                : 1.0;

      // Overload Floor evacuation (triggers before blast unless committing to lethal berserk/cap finish)
      if (this.overloadZones.length > 0) {
        for (const oz of this.overloadZones) {
          if (oz.phase !== 'warning' && !(oz.phase === 'charging' && oz.dwellSec >= OVERLOAD_ZONE_CONSTANTS.DWELL_SEC * 0.7)) {
            continue;
          }
          const dZone = dist(tank.x, tank.y, oz.x, oz.y);
          if (dZone <= oz.radius + tank.effectiveRadius * 0.65) {
            const activeCpHere = this.checkpoints.find(
              (cp) => dist(tank.x, tank.y, cp.x, cp.y) <= cp.radius + 4,
            );
            const capFinishSec = activeCpHere
              ? (1 - activeCpHere.progress) * (GAME_CONSTANTS.BASE_CAPTURE_TIME / tank.stats.captureSpeedMult)
              : Infinity;
            const timeToBlast =
              oz.phase === 'warning'
                ? oz.timerSec
                : OVERLOAD_ZONE_CONSTANTS.DWELL_SEC - oz.dwellSec + OVERLOAD_ZONE_CONSTANTS.WARNING_SEC;
            const safeToFinishCap = activeCpHere && capFinishSec + 0.22 < timeToBlast;
            if (!safeToFinishCap) {
              const escapePos = this.pickOverloadEscapePos(tank, oz);
              const isCritical = oz.phase === 'warning';
              const evadeScore = isCritical
                ? isLowHp && lowReaction === 'berserk' && tank.hp > OVERLOAD_ZONE_CONSTANTS.DAMAGE + 12
                  ? 440
                  : 1050
                : isLowHp && lowReaction === 'survive'
                  ? 680
                  : 460;
              options.push({ pos: escapePos, score: evadeScore, intent: '撤离过载区' });
            }
          }
        }
      }

      // Primed Energy Canister evacuation (reuses unified tactical retreat, zero separate state machine)
      const primedCanisters = this.arenaEvents.getPrimedCanisters();
      if (primedCanisters.length > 0) {
        for (const pc of primedCanisters) {
          const dCan = dist(tank.x, tank.y, pc.x, pc.y);
          if (dCan <= ENERGY_CANISTER_CONSTANTS.BLAST_RADIUS + tank.effectiveRadius * 0.6) {
            const escPos = this.pickTacticalRetreatPos(tank, pc, false, 145);
            options.push({ pos: escPos, score: 1020, intent: '撤离能量罐' });
          }
        }
      }

      // Poison pull (highest priority when outside or near edge of safe zone)
      const distToSafeCenter = dist(tank.x, tank.y, this.poisonCenterX, this.poisonCenterY);
      const poisonWarning = this.elapsedSec >= this.effectivePoisonStartSec - 6;
      if (this.poisonActive || poisonWarning) {
        const safeMargin = this.poisonCurrentRadius - 42;
        if (distToSafeCenter > safeMargin) {
          const urgency = this.poisonActive ? 1200 + (distToSafeCenter - safeMargin) * 4 : 520;
          options.push({
            pos: { x: this.poisonCenterX, y: this.poisonCenterY },
            score: urgency,
            intent: '撤入安全区',
          });
        }
      }

      const contestBoost = activeOrder === 'all_out_contest' ? 240 : 0;
      const retreatPenalty = activeOrder === 'emergency_retreat' ? 240 : 0;

      // Active Checkpoints (maze path-distance & ETA-aware evaluation)
      const poisonShrinkRate = this.poisonMaxRadius / 30;
      for (const cp of this.checkpoints) {
        const d = this.pathfinder.estimatePathDistance(tank.x, tank.y, cp.x, cp.y, riskWeight);
        if (!Number.isFinite(d)) continue;
        let weight = (cp.kind === 'golden' ? 430 : 285) + contestBoost - retreatPenalty;
        if (goal === 'capture') weight *= 1.55;
        else if (goal === 'treasure' && cp.kind === 'golden') weight *= 1.65;
        else if (goal === 'hunt') weight *= 0.65;
        if (isLowHp && lowReaction === 'suicide_cap') weight += 650;
        if (tank.stats.badges.has('prophet_bounty')) weight += 120;
        if (tank.stats.badges.has('fast_hack')) weight += 70;

        const selfEta = d / Math.max(40, tank.stats.moveSpeed);
        let capIntent = cp.kind === 'golden' ? '抢黄金点' : '抢打卡点';
        if (dist(tank.x, tank.y, cp.x, cp.y) <= cp.radius + 4) {
          capIntent = '打卡读条中';
        } else if (visibleEnemies.length > 0) {
          let bestEnemyEta = Infinity;
          for (const e of visibleEnemies) {
            // Use public baseline speed (strictly zero fog-of-war leak of enemy Mobility level)
            const eEta = dist(e.x, e.y, cp.x, cp.y) / Math.max(40, GAME_CONSTANTS.BASE_SPEED);
            if (eEta < bestEnemyEta) bestEnemyEta = eEta;
          }
          const deltaEta = selfEta - bestEnemyEta;
          if (deltaEta > 1.4 && cp.progress > 0.55) {
            weight -= 120;
            capIntent = '绕后截打卡';
          } else if (deltaEta > 0.2 && deltaEta <= 1.4) {
            capIntent = `抢点差 ${deltaEta.toFixed(1)}s`;
          }
        }

        if (this.poisonActive || poisonWarning) {
          const travelSec = selfEta;
          const capSec =
            (1 - cp.progress) * (GAME_CONSTANTS.BASE_CAPTURE_TIME / tank.stats.captureSpeedMult);
          const totalCommitSec = travelSec + capSec;
          const projectedRadius = this.poisonActive
            ? Math.max(0, this.poisonCurrentRadius - poisonShrinkRate * totalCommitSec)
            : this.poisonMaxRadius;
          const cpDistFromCenter = dist(cp.x, cp.y, this.poisonCenterX, this.poisonCenterY);
          const outsideNow = this.poisonActive && cpDistFromCenter > this.poisonCurrentRadius - 8;
          const outsideProjected = cpDistFromCenter > projectedRadius - 12;

          if (outsideNow || outsideProjected) {
            const overshoot = Math.max(0, cpDistFromCenter - projectedRadius);
            const expectedDps = this.poisonActive ? Math.max(8, this.poisonDps) : 8;
            const estimatedPoisonDmg = expectedDps * (outsideNow ? totalCommitSec : capSec * 0.6);
            const fatalDetour = estimatedPoisonDmg >= tank.hp * 0.85;

            if (isLowHp && lowReaction === 'suicide_cap' && !fatalDetour && !outsideNow) {
              weight -= 180 + overshoot * 1.5;
            } else {
              weight -= (outsideNow ? 950 : 620) + overshoot * 4.5 + (fatalDetour ? 450 : 0);
            }
          }
        }

        if (stance === 'stealth') {
          const enemyNearCp = visibleEnemies.some((e) => dist(e.x, e.y, cp.x, cp.y) < 150);
          if (enemyNearCp) weight -= 220;
        }

        if (this.mode === 'team' && tank.strategy.teamSynergy === 'split') {
          const allyNear = this.tanks.some(
            (a) => a.alive && a.id !== tank.id && this.areAllies(tank, a) && dist(a.x, a.y, cp.x, cp.y) < 85,
          );
          if (allyNear) weight -= 160;
        }

        options.push({ pos: { x: cp.x, y: cp.y }, score: weight - d * 0.42, intent: capIntent });
      }

      // Prophet Bounty (Tactics 9): pre-rotate to guaranteed spawns appearing within 3s!
      if (tank.stats.badges.has('prophet_bounty')) {
        for (const s of this.getGuaranteedUpcomingSpawns()) {
          const d = this.pathfinder.estimatePathDistance(tank.x, tank.y, s.x, s.y, riskWeight);
          if (!Number.isFinite(d)) continue;
          let bonus = s.kind === 'chest' ? 480 : s.kind === 'golden' ? 520 : 380;
          if (this.poisonActive) {
            const sDist = dist(s.x, s.y, this.poisonCenterX, this.poisonCenterY);
            if (sDist > this.poisonCurrentRadius - 12) {
              bonus -= 750 + (sDist - this.poisonCurrentRadius) * 4;
            }
          }
          options.push({ pos: { x: s.x, y: s.y }, score: bonus - d * 0.35, intent: '先知抢跑点位' });
        }
      }

      // Active One-Time Tactical Pickup (high-value comeback objective!)
      const activePickup = this.tacticalPickups.getActivePickup();
      if (activePickup) {
        const d = this.pathfinder.estimatePathDistance(
          tank.x,
          tank.y,
          activePickup.x,
          activePickup.y,
          riskWeight,
          this.getPortalPathOptions(tank),
        );
        if (Number.isFinite(d)) {
          const hpRatioNow = tank.hp / Math.max(1, tank.maxHp);
          let weight = 460 + contestBoost - retreatPenalty;
          if (goal === 'capture' || goal === 'balanced') weight += 75;
          if (activePickup.kind === 'overload_shield' && hpRatioNow < 0.65) weight += 110;
          if (activePickup.kind === 'emergency_resupply' && tank.ammo <= 1) weight += 120;
          if (activePickup.kind === 'pulse_core' && hpRatioNow < 0.75) weight += 90;
          if (tank.economyRankRatio <= 0.45) weight += 65; // underdogs prioritize comeback pickups
          if (this.poisonActive) {
            const pDist = dist(activePickup.x, activePickup.y, this.poisonCenterX, this.poisonCenterY);
            if (pDist > this.poisonCurrentRadius - 12) weight -= 800;
          }
          options.push({
            pos: { x: activePickup.x, y: activePickup.y },
            score: weight - d * 0.42,
            intent: `争夺${TACTICAL_PICKUP_META[activePickup.kind].name}`,
          });
        }
      } else {
        const pickupWarn =
          tank.tacticalModule === 'pickup_radar'
            ? this.tacticalPickups.getRadarWarning(this.elapsedSec)
            : this.tacticalPickups.getPublicWarning(this.elapsedSec);
        if (pickupWarn) {
          const d = this.pathfinder.estimatePathDistance(
            tank.x,
            tank.y,
            pickupWarn.x,
            pickupWarn.y,
            riskWeight,
            this.getPortalPathOptions(tank),
          );
          if (Number.isFinite(d)) {
            let weight = 340 + (tank.economyRankRatio <= 0.45 ? 70 : 0);
            if (this.poisonActive) {
              const pDist = dist(pickupWarn.x, pickupWarn.y, this.poisonCenterX, this.poisonCenterY);
              if (pDist > this.poisonCurrentRadius - 14) weight -= 800;
            }
            options.push({
              pos: { x: pickupWarn.x, y: pickupWarn.y },
              score: weight - d * 0.4,
              intent: '预抢战术补给',
            });
          }
        }
      }

      // Active Respec Chests
      for (const ch of this.chests) {
        const d = this.pathfinder.estimatePathDistance(tank.x, tank.y, ch.x, ch.y, riskWeight);
        if (!Number.isFinite(d)) continue;
        let weight = 360 + (activeOrder === 'all_out_contest' ? 180 : 0) - retreatPenalty;
        if (goal === 'treasure') weight = 620;
        else if (goal === 'balanced') weight = 380;
        options.push({ pos: { x: ch.x, y: ch.y }, score: weight - d * 0.45, intent: '奔袭洗点宝箱' });
      }

      // Engineering style: seek a nearby >=3-exit intersection when turret is ready to deploy
      const wantsTurretDeploy =
        tank.stats.badges.has('mini_turret') &&
        !this.turrets.some((tr) => tr.ownerId === tank.id) &&
        tank.turretCooldown <= 0.4;
      if (wantsTurretDeploy && this.pathfinder.getCellExitCount(tank.x, tank.y) < 3) {
        let bestJ: Vec2 | null = null;
        let bestJd = Infinity;
        for (const j of this.maze.junctions) {
          if (this.pathfinder.getCellExitCount(j.x, j.y) < 3) continue;
          const jd = dist(tank.x, tank.y, j.x, j.y);
          if (jd < bestJd && jd < 220) {
            bestJd = jd;
            bestJ = { x: j.x, y: j.y };
          }
        }
        if (bestJ) {
          options.push({ pos: bestJ, score: 340 - bestJd * 0.35, intent: '路口部署哨戒' });
        }
      }

      // Enemy Engagement / Avoidance (strictly using visible enemies or recent memory)
      if (primaryEnemy) {
        const d = this.pathfinder.estimatePathDistance(
          tank.x,
          tank.y,
          primaryEnemy.x,
          primaryEnemy.y,
          riskWeight,
        );
        const directDist = dist(tank.x, tank.y, primaryEnemy.x, primaryEnemy.y);
        let huntWeight = 230;
        if (goal === 'hunt') huntWeight = 420;
        else if (goal === 'capture') huntWeight = 130;

        // Count how many visible enemies currently have direct LOS on us (crossfire check)
        let losThreatCount = 0;
        for (const e of visibleEnemies) {
          if (losCache.get(e.id)) losThreatCount++;
        }

        if (isLowHp && lowReaction === 'survive') {
          const fleePos = this.pickTacticalRetreatPos(tank, primaryEnemy, true, 260);
          options.push({ pos: fleePos, score: 560, intent: '残血撤出火线' });
        } else if (isLowHp && lowReaction === 'berserk') {
          options.push({ pos: { x: primaryEnemy.x, y: primaryEnemy.y }, score: 580 - d * 0.2, intent: '残血拼命反打' });
        } else if (stance === 'stealth') {
          if (directDist < 220) {
            const coverPos = this.pickTacticalRetreatPos(tank, primaryEnemy, true, 250);
            options.push({ pos: coverPos, score: 420, intent: '绕掩体避视野' });
          }
        } else if (stance === 'rush') {
          // Opportunistic rush: avoid feeding into multi-way crossfire or pushing with empty mag
          const crossfireDanger = losThreatCount >= 2 && tank.hp / tank.maxHp < (this.tuning?.rushRetreatHp ?? 0.85);
          const reloadingNearEnemy = tank.ammo === 0 && directDist < 180;
          if (crossfireDanger || reloadingNearEnemy) {
            const resetPos = this.pickTacticalRetreatPos(tank, primaryEnemy, true, 165);
            options.push({
              pos: resetPos,
              score: huntWeight + 150,
              intent: reloadingNearEnemy ? '换弹绕掩体再突' : '避交叉火力找单挑',
            });
          } else if (directDist < 92) {
            // Close-quarters perpendicular flank instead of turning away and fleeing
            const toAng = Math.atan2(primaryEnemy.y - tank.y, primaryEnemy.x - tank.x);
            const sideSign = ((tank.id.charCodeAt(0) + Math.floor(this.elapsedSec / 2.5)) % 2 === 0) ? 1 : -1;
            const flankAng = toAng + sideSign * (Math.PI * 0.52);
            const flankX = clamp(tank.x + Math.cos(flankAng) * 76, 36, this.maze.width - 36);
            const flankY = clamp(tank.y + Math.sin(flankAng) * 76, 36, this.maze.height - 36);
            options.push({
              pos: { x: flankX, y: flankY },
              score: huntWeight + 135,
              intent: '近距侧翼绕切',
            });
          } else {
            // Push decisively when loaded & target is isolated / reloading / HP-disadvantaged
            const enemyWeak =
              primaryEnemy.ammo === 0 ||
              primaryEnemy.hp / primaryEnemy.maxHp < tank.hp / tank.maxHp - 0.1 ||
              losThreatCount <= 1;
            const commitBonus = enemyWeak ? 140 : 75;
            options.push({
              pos: { x: primaryEnemy.x, y: primaryEnemy.y },
              score: huntWeight + commitBonus - d * 0.2,
              intent: '抓窗贴脸突进',
            });
          }
        } else if (stance === 'kite') {
          if (primaryEnemy.invulnTimer > 0 && directDist < 200) {
            const coverPos = this.pickTacticalRetreatPos(tank, primaryEnemy, true, 210);
            options.push({ pos: coverPos, score: huntWeight + 125, intent: '避开对手无敌' });
          } else if (directDist < 118) {
            const kitePos = this.pickTacticalRetreatPos(tank, primaryEnemy, false, 162);
            options.push({ pos: kitePos, score: huntWeight + 70, intent: '风筝拉扯距离' });
          } else if (directDist <= 185) {
            const strafePos = this.pickTacticalRetreatPos(tank, primaryEnemy, false, 158);
            options.push({ pos: strafePos, score: huntWeight + 15, intent: '中距稳步拉扯' });
          } else {
            options.push({
              pos: { x: primaryEnemy.x, y: primaryEnemy.y },
              score: huntWeight - 10 - d * 0.34,
              intent: '逼近中距消耗',
            });
          }
        } else if (stance === 'ricochet') {
          const bankCorner = this.pickRicochetCornerPos(tank, primaryEnemy);
          if (bankCorner) {
            options.push({ pos: bankCorner, score: huntWeight + 110, intent: '绕墙找折射角' });
          } else if (directDist < 115) {
            const bankPos = this.pickTacticalRetreatPos(tank, primaryEnemy, false, 170);
            options.push({ pos: bankPos, score: huntWeight + 50, intent: '拉开寻折射位' });
          } else {
            options.push({
              pos: { x: primaryEnemy.x, y: primaryEnemy.y },
              score: huntWeight + 20 - d * 0.3,
              intent: '逼近寻折射位',
            });
          }
        }
      } else if (recentMemPos && stance !== 'stealth' && !(isLowHp && lowReaction === 'survive')) {
        const dMem = this.pathfinder.estimatePathDistance(
          tank.x,
          tank.y,
          recentMemPos.x,
          recentMemPos.y,
          riskWeight,
        );
        if (Number.isFinite(dMem) && dMem > 42) {
          const memWeight = goal === 'hunt' ? 280 : 170;
          options.push({ pos: recentMemPos, score: memWeight - dMem * 0.3, intent: '追索残影坐标' });
        }
      }

      // Team Synergy: group up with nearest alive ally
      if (this.mode === 'team' && tank.strategy.teamSynergy === 'group') {
        let nearestAlly: TankEntity | null = null;
        let nearestDist = Infinity;
        for (const a of this.tanks) {
          if (a.alive && a.id !== tank.id && this.areAllies(tank, a)) {
            const da = dist(tank.x, tank.y, a.x, a.y);
            if (da < nearestDist) {
              nearestDist = da;
              nearestAlly = a;
            }
          }
        }
        if (nearestAlly && nearestDist > 140) {
          options.push({ pos: { x: nearestAlly.x, y: nearestAlly.y }, score: 215, intent: '向队友靠拢' });
        }
      }

      // Commander Order macro override options (3s tactical window)
      if (activeOrder === 'emergency_retreat') {
        const threatRef =
          primaryEnemy ??
          (this.overloadZones.length > 0
            ? [...this.overloadZones].sort(
                (a, b) => dist(tank.x, tank.y, a.x, a.y) - dist(tank.x, tank.y, b.x, b.y),
              )[0]
            : null);
        const retreatPos = threatRef
          ? this.pickTacticalRetreatPos(tank, threatRef, true, 265)
          : { x: this.poisonCenterX, y: this.poisonCenterY };
        options.push({
          pos: retreatPos,
          score: 920,
          intent: '指令·紧急撤离',
        });
      } else if (activeOrder === 'focus_fire' && primaryEnemy) {
        const dFocus = this.pathfinder.estimatePathDistance(
          tank.x,
          tank.y,
          primaryEnemy.x,
          primaryEnemy.y,
          riskWeight * 0.7,
        );
        if (Number.isFinite(dFocus)) {
          options.push({
            pos: { x: primaryEnemy.x, y: primaryEnemy.y },
            score: 680 - dFocus * 0.16,
            intent: `指令·集火 ${primaryEnemy.name}`,
          });
        }
      }

      // Tactical patrol when no visible enemies or high-priority objectives
      if (
        !tank.patrolPos ||
        dist(tank.x, tank.y, tank.patrolPos.x, tank.patrolPos.y) < 34 ||
        (this.poisonActive &&
          dist(tank.patrolPos.x, tank.patrolPos.y, this.poisonCenterX, this.poisonCenterY) >
            Math.max(70, this.poisonCurrentRadius - 35))
      ) {
        tank.patrolPos = this.pickPatrolPoint(tank);
      }
      options.push({ pos: tank.patrolPos, score: 65, intent: '迷宫巡航索敌' });

      // Target continuity hysteresis: avoid ping-pong oscillation between close-scored options
      if (tank.goalPos) {
        for (const opt of options) {
          if (dist(opt.pos.x, opt.pos.y, tank.goalPos.x, tank.goalPos.y) <= 48) {
            opt.score += 55;
          }
        }
      }

      // Ultra bounded consequence evaluator (top 6 candidates, public map & visible enemies only)
      if (tank.aiDifficulty === 'ultra' && options.length > 1) {
        options.sort((a, b) => b.score - a.score);
        const evalCount = Math.min(6, options.length);
        const canistersSnap = this.arenaEvents.getCanistersSnap();
        const hpRatioNow = tank.hp / Math.max(1, tank.maxHp);
        for (let i = 0; i < evalCount; i++) {
          const opt = options[i];
          if (canistersSnap) {
            for (const c of canistersSnap) {
              const dc = dist(opt.pos.x, opt.pos.y, c.x, c.y);
              if (dc <= 92) {
                opt.score -= c.state === 'primed' ? 260 : hpRatioNow < 0.5 ? 110 : 55;
              }
            }
          }
          for (const oz of this.overloadZones) {
            if (oz.phase === 'warning' || oz.phase === 'charging') {
              if (dist(opt.pos.x, opt.pos.y, oz.x, oz.y) <= oz.radius + 18) {
                opt.score -= oz.phase === 'warning' ? 240 : hpRatioNow < 0.55 ? 105 : 40;
              }
            }
          }
          if (this.poisonActive && hpRatioNow < 0.45) {
            const dCenter = dist(opt.pos.x, opt.pos.y, this.poisonCenterX, this.poisonCenterY);
            if (dCenter > this.poisonCurrentRadius - 48) {
              opt.score -= 180;
            }
          }
          if (visibleEnemies.length > 0 && opt.intent?.includes('打卡')) {
            const myDist = dist(tank.x, tank.y, opt.pos.x, opt.pos.y);
            const enemyMin = Math.min(
              ...visibleEnemies.map((e) => dist(e.x, e.y, opt.pos.x, opt.pos.y)),
            );
            if (myDist + 35 < enemyMin) {
              opt.score += 85;
            } else if (hpRatioNow < 0.35 && enemyMin + 40 < myDist) {
              opt.score -= 95;
            }
          }
        }
      }

      const pathOpts = this.getPortalPathOptions(tank);
      options.sort((a, b) => b.score - a.score);
      // Pick highest-scoring reachable option so unreachable targets cleanly fall back
      let chosenOpt = options[0];
      let chosenPath: Vec2[] = [];
      for (const opt of options) {
        const search = this.pathfinder.findPathResult(
          tank.x,
          tank.y,
          opt.pos.x,
          opt.pos.y,
          riskWeight,
          pathOpts,
        );
        if (search.reachable) {
          chosenOpt = opt;
          chosenPath = search.path;
          break;
        }
      }
      tank.goalPos = chosenOpt.pos;
      tank.intentHint = chosenOpt.intent;
      tank.path = chosenPath;
    }

    // 2. Micro Aiming & Shooting Layer
    this.updateTankAimAndFire(tank, visibleEnemies, primaryEnemy, dt);
  }

  private updateTankAimAndFire(
    tank: TankEntity,
    visibleEnemies: TankEntity[],
    primaryEnemy: TankEntity | null,
    dt: number,
  ): void {
    // Find visible enemy mini-turrets within 240px so AI actively clears threatening turrets
    const nearbyEnemyTurrets: TurretEntity[] = [];
    for (const tr of this.turrets) {
      if (tr.ownerId === tank.id) continue;
      if (this.mode === 'team' && tr.teamId !== null && tr.teamId === tank.teamId) continue;
      if (dist(tank.x, tank.y, tr.x, tr.y) <= 240) {
        nearbyEnemyTurrets.push(tr);
      }
    }

    // Fast path when no enemies or enemy turrets are visible: align turret to hull without allocating ray targets
    if (visibleEnemies.length === 0 && nearbyEnemyTurrets.length === 0) {
      const turretTurnRate = tank.stats.turnSpeed * 2.1;
      const diff = angleDiff(tank.turretAngle, tank.angle);
      tank.turretAngle = normalizeAngle(
        tank.turretAngle + clamp(diff, -turretTurnRate * dt, turretTurnRate * dt),
      );
      tank.hasValidShot = false;
      return;
    }

    const diffCfg = AI_DIFFICULTY_META[tank.aiDifficulty];
    const immuneToSelf = tank.stats.badges.has('blast_liner');
    const canGeo = tank.stats.badges.has('geometry_master');
    const stance = tank.strategy.engageStance;
    const maxScanBounces =
      stance === 'stealth'
        ? canGeo
          ? 1
          : 0
        : canGeo
          ? Math.min(tank.stats.maxBounces, tank.aiDifficulty === 'low' ? 1 : 3)
          : stance === 'ricochet'
            ? Math.min(
                tank.stats.maxBounces,
                tank.aiDifficulty === 'low' ? 0 : Math.max(diffCfg.maxRicochetScan, 2),
              )
            : Math.min(tank.stats.maxBounces, Math.min(diffCfg.maxRicochetScan, 1));

    // Build target list for raycasting (only visible enemies + self so we never snipe cloaked/out-of-sight tanks)
    const visibleSet = new Set(visibleEnemies.map((e) => e.id));
    const rayTargets: RicochetTarget[] = this.tanks
      .filter((t) => t.alive && (t.id === tank.id || visibleSet.has(t.id)))
      .map((t) => ({
        id: t.id,
        x: t.x,
        y: t.y,
        radius: t.effectiveRadius + 2,
        isEnemy: !this.areAllies(tank, t),
        isSelf: t.id === tank.id,
      }));

    let chosenAngle: number | null = null;
    let bestShotPriority = -Infinity;

    // A) Try direct lead shot at visible enemies ONLY (lead factor scales with AI difficulty)
    for (const enemy of visibleEnemies) {
      const d = dist(tank.x, tank.y, enemy.x, enemy.y);
      const travelTime = clamp(d / tank.stats.bulletSpeed, 0, 0.7);
      const leadX = enemy.x + enemy.vx * travelTime * diffCfg.leadAimFactor;
      const leadY = enemy.y + enemy.vy * travelTime * diffCfg.leadAimFactor;
      const directAngle = Math.atan2(leadY - tank.y, leadX - tank.x);

      // If rushing/kiting without blast_liner, avoid firing directly into a near wall that bounces straight back at self
      const safetyBounces = immuneToSelf || d > 110 ? 0 : 1;
      const res = traceRicochetShot(
        tank.x,
        tank.y,
        directAngle,
        safetyBounces,
        Math.min(520, d + 60),
        GAME_CONSTANTS.BULLET_RADIUS,
        WALL_HALF,
        this.maze.walls,
        this.destroyedWalls,
        rayTargets,
        immuneToSelf,
        this.absorberWalls,
      );

      if (res.hitsEnemyId && !res.hitsSelf) {
        const prio = (res.hitsEnemyId === primaryEnemy?.id ? 200 : 120) - d * 0.2;
        if (prio > bestShotPriority) {
          bestShotPriority = prio;
          chosenAngle = directAngle;
        }
      }
    }

    // B) Wall-breaker opportunistic & shortcut breach shot:
    // 1) Visible enemy behind destructible wall (<260px), OR
    // 2) Active goal (checkpoint/chest/enemy) blocked by a destructible wall that causes a large A* detour
    const nextIsWallBreaker =
      tank.stats.badges.has('wall_breaker') && (tank.shotCounter + 1) % 3 === 0;
    if (chosenAngle === null && nextIsWallBreaker) {
      if (primaryEnemy) {
        const d = dist(tank.x, tank.y, primaryEnemy.x, primaryEnemy.y);
        if (d < 260) {
          const ang = Math.atan2(primaryEnemy.y - tank.y, primaryEnemy.x - tank.x);
          const wallHit = sweepBulletAgainstWalls(
            tank.x,
            tank.y,
            Math.cos(ang) * d,
            Math.sin(ang) * d,
            GAME_CONSTANTS.BULLET_RADIUS,
            WALL_HALF,
            this.maze.walls,
            this.destroyedWalls,
          );
          if (wallHit && wallHit.wall.destructible) {
            chosenAngle = ang;
            bestShotPriority = 95;
          }
        }
      }
      if (chosenAngle === null && tank.goalPos && tank.path.length >= 2) {
        const directDist = dist(tank.x, tank.y, tank.goalPos.x, tank.goalPos.y);
        if (directDist >= 54 && directDist <= 220) {
          let pathLen = 0;
          let px = tank.x;
          let py = tank.y;
          for (const wp of tank.path) {
            pathLen += dist(px, py, wp.x, wp.y);
            px = wp.x;
            py = wp.y;
          }
          if (pathLen > directDist * 1.35) {
            const ang = Math.atan2(tank.goalPos.y - tank.y, tank.goalPos.x - tank.x);
            const wallHit = sweepBulletAgainstWalls(
              tank.x,
              tank.y,
              Math.cos(ang) * directDist,
              Math.sin(ang) * directDist,
              GAME_CONSTANTS.BULLET_RADIUS,
              WALL_HALF,
              this.maze.walls,
              this.destroyedWalls,
            );
            if (wallHit && wallHit.wall.destructible && wallHit.t * directDist <= 120) {
              chosenAngle = ang;
              bestShotPriority = 85;
            }
          }
        }
      }
    }

    // C) Analytical Mirror-Image Ricochet Bank-Shot Solver!
    const preferRicochet =
      tank.stats.badges.has('ricochet_amp') && tank.strategy.engageStance === 'ricochet';
    if (
      (chosenAngle === null || preferRicochet) &&
      visibleEnemies.length > 0 &&
      maxScanBounces >= 1 &&
      tank.ammo > 0 &&
      tank.fireCooldown <= 0.12
    ) {
      const maxRange = canGeo ? 640 : 440;
      const bankTargets = primaryEnemy
        ? [primaryEnemy, ...visibleEnemies.filter((e) => e.id !== primaryEnemy.id).slice(0, 1)]
        : visibleEnemies.slice(0, 2);

      for (const tgt of bankTargets) {
        const candAngles = findAnalyticalRicochetAngles(
          tank.x,
          tank.y,
          tgt.x,
          tgt.y,
          maxRange,
          this.maze.walls,
          this.destroyedWalls,
          canGeo,
          this.absorberWalls,
        );
        for (let i = 0; i < candAngles.length; i++) {
          const testAngle = candAngles[i];
          const res = traceRicochetShot(
            tank.x,
            tank.y,
            testAngle,
            maxScanBounces,
            maxRange,
            GAME_CONSTANTS.BULLET_RADIUS,
            WALL_HALF,
            this.maze.walls,
            this.destroyedWalls,
            rayTargets,
            immuneToSelf,
            this.absorberWalls,
          );
          if (res.hitsEnemyId && !res.hitsSelf && res.bouncesUsed >= 1) {
            let prio = 135 - res.bouncesUsed * 10 - res.totalDist * 0.09;
            if (tank.stats.badges.has('ricochet_amp')) prio += res.bouncesUsed * 35;
            if (res.hitsEnemyId === primaryEnemy?.id) prio += 45;
            if (prio > bestShotPriority) {
              bestShotPriority = prio;
              chosenAngle = testAngle;
            }
          }
        }
      }

      // Compact fallback radial scan for 3-bounce trick shots when Geometry Master is active
      if (chosenAngle === null && canGeo) {
        const numRays = 16;
        const baseOffset = (this.elapsedSec * 1.7 + tank.id.charCodeAt(0)) % (Math.PI * 2);
        for (let i = 0; i < numRays; i++) {
          const testAngle = baseOffset + (i * Math.PI * 2) / numRays;
          const res = traceRicochetShot(
            tank.x,
            tank.y,
            testAngle,
            maxScanBounces,
            maxRange,
            GAME_CONSTANTS.BULLET_RADIUS,
            WALL_HALF,
            this.maze.walls,
            this.destroyedWalls,
            rayTargets,
            immuneToSelf,
            this.absorberWalls,
          );
          if (res.hitsEnemyId && !res.hitsSelf) {
            let prio = 115 - res.bouncesUsed * 12 - res.totalDist * 0.1;
            if (tank.stats.badges.has('ricochet_amp')) prio += res.bouncesUsed * 30;
            if (res.hitsEnemyId === primaryEnemy?.id) prio += 40;
            if (prio > bestShotPriority) {
              bestShotPriority = prio;
              chosenAngle = testAngle;
            }
          }
        }
      }
    }

    // D) Enemy Mini-Turret Clearing: only clear enemy turrets when no enemy tank shot exists
    // (prevents turrets from acting as an ammo-draining taunt decoy during live tank duels)
    if (chosenAngle === null && nearbyEnemyTurrets.length > 0 && (tank.ammo >= 2 || visibleEnemies.length === 0)) {
      for (const tr of nearbyEnemyTurrets) {
        const dTr = dist(tank.x, tank.y, tr.x, tr.y);
        if (dTr > 205) continue;
        if (
          !hasLineOfSight(
            tank.x,
            tank.y,
            tr.x,
            tr.y,
            this.maze.walls,
            this.destroyedWalls,
            WALL_HALF,
          )
        ) {
          continue;
        }
        const trPrio = 140 - dTr * 0.25;
        if (trPrio > bestShotPriority) {
          bestShotPriority = trPrio;
          chosenAngle = Math.atan2(tr.y - tank.y, tr.x - tank.x);
        }
      }
    }

    // E) Opportunistic Energy Canister detonation when an enemy is right next to an intact canister
    const intactCanisters = this.arenaEvents.getIntactCanisters();
    if (intactCanisters.length > 0 && visibleEnemies.length > 0 && tank.ammo > 0) {
      for (const can of intactCanisters) {
        const dSelf = dist(tank.x, tank.y, can.x, can.y);
        if (dSelf <= ENERGY_CANISTER_CONSTANTS.BLAST_RADIUS + 14 || dSelf > 260) continue;
        const enemyNearCan = visibleEnemies.some(
          (e) => dist(e.x, e.y, can.x, can.y) <= ENERGY_CANISTER_CONSTANTS.BLAST_RADIUS - 6,
        );
        if (!enemyNearCan) continue;
        if (
          hasLineOfSight(
            tank.x,
            tank.y,
            can.x,
            can.y,
            this.maze.walls,
            this.destroyedWalls,
            WALL_HALF,
          )
        ) {
          const canPrio = 185 - dSelf * 0.2;
          if (canPrio > bestShotPriority) {
            bestShotPriority = canPrio;
            chosenAngle = Math.atan2(can.y - tank.y, can.x - tank.x);
          }
        }
      }
    }

    // Smoothly rotate turret toward chosenAngle (or body angle if no target)
    const desiredTurret =
      chosenAngle !== null
        ? chosenAngle
        : primaryEnemy
          ? Math.atan2(primaryEnemy.y - tank.y, primaryEnemy.x - tank.x)
          : tank.angle;

    const primaryDist = primaryEnemy ? dist(tank.x, tank.y, primaryEnemy.x, primaryEnemy.y) : Infinity;
    const rushCqcTrack = stance === 'rush' && primaryDist < 185 ? 2.65 : 2.1;
    const turretTurnRate = tank.stats.turnSpeed * rushCqcTrack;
    const diff = angleDiff(tank.turretAngle, desiredTurret);
    tank.turretAngle = normalizeAngle(
      tank.turretAngle + clamp(diff, -turretTurnRate * dt, turretTurnRate * dt),
    );

    tank.hasValidShot = chosenAngle !== null;
    if (chosenAngle !== null) {
      tank.aimAngle = chosenAngle;
    }

    // Fire if aligned, loaded, and off cooldown!
    // Stealth stance trades proactive poke firepower for safety even without optical_camo:
    // fires freely in close self-defense, to finish low-HP foes, or to interrupt cappers,
    // while holding long-range or multi-enemy exposed shots.
    let stealthHold = false;
    const focusFireActive =
      tank.commanderOrderTimer > 0 && tank.commanderOrderId === 'focus_fire';
    if (stance === 'stealth' && primaryEnemy && !focusFireActive) {
      const targetCapping = this.checkpoints.some(
        (cp) => dist(primaryEnemy.x, primaryEnemy.y, cp.x, cp.y) <= cp.radius + 8,
      );
      const targetLowHp = primaryEnemy.hp / primaryEnemy.maxHp <= 0.45;
      const inCloseSelfDefense = primaryDist <= 145;
      const lateForceFight = this.poisonActive && this.poisonCurrentRadius < 180;
      if (tank.cloaked && primaryDist > 135) {
        stealthHold = true;
      } else if (!inCloseSelfDefense && !targetLowHp && !targetCapping && !lateForceFight) {
        if (primaryDist > 170 || visibleEnemies.length >= 2) {
          stealthHold = true;
        }
      }
    }

    const alignTol = stance === 'rush' && primaryDist < 160 ? 0.19 : 0.16;
    if (
      chosenAngle !== null &&
      !stealthHold &&
      tank.silenceTimer <= 0 &&
      Math.abs(angleDiff(tank.turretAngle, chosenAngle)) < alignTol &&
      tank.ammo > 0 &&
      tank.fireCooldown <= 0
    ) {
      // Combine AI difficulty aim error + movement spread (Precision reduces spread; Steady Aim removes movement penalty)
      const baseErrRad = ((diffCfg.aimErrorDeg * Math.PI) / 180) * tank.stats.aimSpreadMult;
      const movingFast = Math.hypot(tank.vx, tank.vy) > 30;
      const cqcStability = stance === 'rush' && primaryDist < 165 ? 0.35 : 1.0;
      const moveSpreadRad =
        movingFast && !tank.stats.badges.has('steady_aim')
          ? ((2.6 * Math.PI) / 180) * tank.stats.aimSpreadMult * cqcStability
          : 0;
      const totalSpread = baseErrRad + moveSpreadRad;
      const fireAngle =
        totalSpread > 0
          ? normalizeAngle(tank.turretAngle + (Math.random() * 2 - 1) * totalSpread)
          : tank.turretAngle;
      this.fireTankWeapon(tank, fireAngle);
    }
  }

  private fireTankWeapon(tank: TankEntity, angle: number): void {
    // Fire Rate 9: armed Frenzy activates its 4s double fire-rate window on the first real follow-up shot
    if (tank.frenzyPendingTimer > 0) {
      tank.frenzyTimer = 4.0;
      tank.frenzyPendingTimer = 0;
    }
    tank.ammo--;
    tank.shotCounter++;
    let cdMult = tank.frenzyTimer > 0 ? 0.5 : 1.0;
    if (tank.stats.badges.has('steady_aim')) {
      cdMult *= 0.82;
    }
    tank.fireCooldown = GAME_CONSTANTS.FIRE_COOLDOWN_SEC * cdMult;

    const isWallBreaker =
      tank.stats.badges.has('wall_breaker') && tank.shotCounter % 3 === 0;
    const isSniperBeam =
      tank.stats.badges.has('piercing_sniper') && tank.shotCounter % 4 === 0;
    this.spawnProjectileVolley(tank, angle, isWallBreaker, false, isSniperBeam);

    // Fire Rate 3: double_burst (every 3rd shot triggers a fast follow-up shot)
    if (tank.stats.badges.has('double_burst') && tank.shotCounter % 3 === 0) {
      tank.pendingBurstTimer = 0.11;
      tank.pendingBurstAngle = angle;
    }
  }

  private spawnProjectileVolley(
    tank: TankEntity,
    baseAngle: number,
    isWallBreaker: boolean,
    forceSingle = false,
    isSniperBeam = false,
  ): void {
    tank.lastFireTime = this.elapsedSec;
    this.lastCombatOrCapSec = this.elapsedSec;
    const isFan = !forceSingle && tank.stats.badges.has('fan_barrage');
    if (isFan) this.recordPublicClue(tank.id, '三发扇形');
    if (isWallBreaker) this.recordPublicClue(tank.id, '破墙巨炮');
    if (isSniperBeam) this.recordPublicClue(tank.id, '穿透狙击');
    const offsets = isFan ? [-0.16, 0, 0.16] : [0];
    const dmgScale = isFan ? 0.46 : forceSingle && tank.stats.badges.has('fan_barrage') ? 0.65 : 1.0;

    for (let i = 0; i < offsets.length; i++) {
      const a = baseAngle + offsets[i];
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const muzzleDist = GAME_CONSTANTS.TANK_RADIUS + 5;

      // Ensure muzzle doesn't spawn past a wall if tank is pressed against it
      const muzzleCheck = sweepBulletAgainstWalls(
        tank.x,
        tank.y,
        cos * muzzleDist,
        sin * muzzleDist,
        GAME_CONSTANTS.BULLET_RADIUS,
        WALL_HALF,
        this.maze.walls,
        this.destroyedWalls,
      );
      const spawnDist = muzzleCheck ? Math.max(2, muzzleCheck.t * muzzleDist - 2) : muzzleDist;

      const isCenter = i === Math.floor(offsets.length / 2);
      const shellWallBreaker = isWallBreaker && isCenter;
      const shellSniper = isSniperBeam && isCenter;
      const directCalibMult =
        tank.tacticalModule === 'direct_calibrator' && this.arenaRuleId === 'absorber_walls'
          ? 1.12
          : 1.0;
      const shellSpeed =
        (shellSniper ? tank.stats.bulletSpeed * 1.9 : tank.stats.bulletSpeed) * directCalibMult;
      const shellDmg = tank.stats.bulletDamage * dmgScale * (shellSniper ? 1.15 : 1.0);

      const sx = tank.x + cos * spawnDist;
      const sy = tank.y + sin * spawnDist;
      this.bullets.push({
        id: this.nextBulletId++,
        ownerId: tank.id,
        teamId: tank.teamId,
        color: shellSniper ? '#F59E0B' : shellWallBreaker ? '#F97316' : tank.color,
        x: sx,
        y: sy,
        vx: cos * shellSpeed,
        vy: sin * shellSpeed,
        speed: shellSpeed,
        radius: shellWallBreaker ? GAME_CONSTANTS.BULLET_RADIUS + 1.5 : GAME_CONSTANTS.BULLET_RADIUS,
        baseDamage: shellDmg,
        bounces: 0,
        maxBounces: shellSniper ? Math.max(1, tank.stats.maxBounces) : tank.stats.maxBounces,
        age: 0,
        isWallBreaker: shellWallBreaker,
        isExplosive: tank.stats.badges.has('he_splash'),
        isHoming: tank.stats.badges.has('magnetic_curve'),
        actuallyCurved: false,
        ricochetAmp: tank.stats.badges.has('ricochet_amp'),
        armorPiercing: tank.stats.badges.has('armor_piercing'),
        isSniperBeam: shellSniper,
        pierceRemaining: shellSniper ? 1 : 0,
        tracePoints: [{ x: Math.round(sx * 10) / 10, y: Math.round(sy * 10) / 10 }],
      });
    }

    this.emitVfx(
      isSniperBeam ? 'sniper_beam' : 'fire',
      tank.x + Math.cos(baseAngle) * (GAME_CONSTANTS.TANK_RADIUS + 6),
      tank.y + Math.sin(baseAngle) * (GAME_CONSTANTS.TANK_RADIUS + 6),
      {
        x2: tank.x + Math.cos(baseAngle) * 140,
        y2: tank.y + Math.sin(baseAngle) * 140,
        color: isSniperBeam ? '#F59E0B' : isWallBreaker ? '#F97316' : tank.color,
        actorId: tank.id,
      },
    );
  }

  private computeDodgeVector(tank: TankEntity): { dx: number; dy: number; urgentThreat: boolean } {
    const diffCfg = AI_DIFFICULTY_META[tank.aiDifficulty];
    const isBerserk = tank.hp / tank.maxHp < 0.3 && tank.strategy.lowHpReaction === 'berserk';
    const hasNimble = tank.stats.badges.has('nimble_evade');
    const mob = tank.attributes.mobility;
    const awarenessMult =
      tank.aiDifficulty === 'low'
        ? 0.62
        : tank.aiDifficulty === 'ultra'
          ? 1.24
          : tank.aiDifficulty === 'xhigh'
            ? 1.18
            : 1.0;
    // Smoothed Mobility 3 dodge milestone: avoids the abrupt 0.36s -> 0.72s cliff while continuing to reward Mob 4..10
    const lookahead =
      (hasNimble ? 0.62 + Math.max(0, mob - 3) * 0.02 : 0.36 + mob * 0.03) * awarenessMult;
    const senseRange =
      (hasNimble ? 166 + Math.max(0, mob - 3) * 6 : 105 + mob * 12) * awarenessMult;
    const baseStrength =
      (hasNimble ? 1.92 + Math.max(0, mob - 3) * 0.1 : 0.9 + mob * 0.14) * diffCfg.dodgeScale;
    const dodgePad = hasNimble ? 14.5 + Math.max(0, mob - 3) * 0.7 : 9 + mob * 0.8;
    // Berserk commits aggressively only when loaded AND able to trade direct fire;
    // preserves dodge while reloading or moving through blind corridors so it doesn't eat free hits.
    let berserkHasDirectTrade = false;
    if (isBerserk && tank.ammo > 0) {
      berserkHasDirectTrade = this.tanks.some(
        (o) =>
          o.alive &&
          !this.areAllies(tank, o) &&
          dist(tank.x, tank.y, o.x, o.y) <= tank.stats.visionRange &&
          hasLineOfSight(
            tank.x,
            tank.y,
            o.x,
            o.y,
            this.maze.walls,
            this.destroyedWalls,
            WALL_HALF,
          ),
      );
    }
    const dodgeStrength = isBerserk
      ? berserkHasDirectTrade
        ? baseStrength * 0.55
        : baseStrength * 0.9
      : baseStrength;

    let dodgeX = 0;
    let dodgeY = 0;
    let urgentThreat = false;

    for (const b of this.bullets) {
      // Ignore friendly bullets and own bullets if blast_liner
      if (b.ownerId !== tank.id && this.mode === 'team' && b.teamId !== null && b.teamId === tank.teamId) {
        continue;
      }
      if (b.ownerId === tank.id && (tank.stats.badges.has('blast_liner') || b.bounces === 0)) {
        continue;
      }

      const rx = tank.x - b.x;
      const ry = tank.y - b.y;
      const d = Math.hypot(rx, ry);
      if (d > senseRange) continue;

      const bSpeedSq = b.vx * b.vx + b.vy * b.vy;
      if (bSpeedSq < 1) continue;

      // Truncate bullet lookahead ray against first maze wall; if blocked before reaching tank, check 1-bounce reflection!
      let segOriginX = b.x;
      let segOriginY = b.y;
      let segVx = b.vx;
      let segVy = b.vy;
      let segDur = lookahead;

      const wallAhead = sweepBulletAgainstWalls(
        b.x,
        b.y,
        b.vx * lookahead,
        b.vy * lookahead,
        b.radius,
        WALL_HALF,
        this.maze.walls,
        this.destroyedWalls,
      );
      if (wallAhead) {
        const hitTime = wallAhead.t * lookahead;
        const directT = clamp((rx * b.vx + ry * b.vy) / bSpeedSq, 0, hitTime);
        const directMiss = Math.hypot(
          tank.x - (b.x + b.vx * directT),
          tank.y - (b.y + b.vy * directT),
        );
        const dangerCheckR = tank.effectiveRadius + b.radius + dodgePad;
        if (directMiss < dangerCheckR && directT > 0) {
          segDur = hitTime;
        } else if (
          !this.absorberWalls.has(wallAhead.wall.id) &&
          b.bounces < b.maxBounces &&
          hitTime < lookahead
        ) {
          const dot = b.vx * wallAhead.nx + b.vy * wallAhead.ny;
          segOriginX = wallAhead.x + wallAhead.nx * 0.4;
          segOriginY = wallAhead.y + wallAhead.ny * 0.4;
          segVx = b.vx - 2 * dot * wallAhead.nx;
          segVy = b.vy - 2 * dot * wallAhead.ny;
          segDur = lookahead - hitTime;
        } else {
          continue;
        }
      }

      const relX = tank.x - segOriginX;
      const relY = tank.y - segOriginY;
      const tClosest = clamp((relX * segVx + relY * segVy) / bSpeedSq, 0, segDur);
      if (tClosest <= 0) continue;

      const closestX = segOriginX + segVx * tClosest;
      const closestY = segOriginY + segVy * tClosest;
      const missX = tank.x - closestX;
      const missY = tank.y - closestY;
      const missDist = Math.hypot(missX, missY);
      const dangerR = tank.effectiveRadius + b.radius + dodgePad;

      if (missDist < dangerR) {
        if (tClosest < 0.28) urgentThreat = true;
        // Push perpendicular to bullet direction
        let px = missX;
        let py = missY;
        if (missDist < 0.1) {
          px = -b.vy;
          py = b.vx;
        }
        const plen = Math.hypot(px, py) || 1;
        const w = ((dangerR - missDist) / dangerR) * dodgeStrength;
        dodgeX += (px / plen) * w;
        dodgeY += (py / plen) * w;
      }
    }

    return { dx: dodgeX, dy: dodgeY, urgentThreat };
  }

  private updateTankMovement(tank: TankEntity, dt: number): void {
    // Check if currently standing inside a checkpoint we want to capture
    const insideTargetCp = this.checkpoints.find(
      (cp) => dist(tank.x, tank.y, cp.x, cp.y) <= cp.radius - 4,
    );
    const shouldHoldCp =
      insideTargetCp &&
      tank.goalPos &&
      dist(tank.goalPos.x, tank.goalPos.y, insideTargetCp.x, insideTargetCp.y) < 20;

    // Pop reached waypoints
    while (tank.path.length > 0 && dist(tank.x, tank.y, tank.path[0].x, tank.path[0].y) < 16) {
      tank.path.shift();
    }

    let moveX = 0;
    let moveY = 0;

    if (tank.wiggleTimer > 0) {
      tank.wiggleTimer -= dt;
      moveX = Math.cos(tank.wiggleAngle);
      moveY = Math.sin(tank.wiggleAngle);
    } else if (!shouldHoldCp && tank.path.length > 0) {
      const wp = tank.path[0];
      const dx = wp.x - tank.x;
      const dy = wp.y - tank.y;
      const d = Math.hypot(dx, dy) || 1;
      moveX = dx / d;
      moveY = dy / d;
    }

    // Bullet dodge steering
    const dodge = this.computeDodgeVector(tank);
    if (dodge.dx !== 0 || dodge.dy !== 0) {
      moveX += dodge.dx;
      moveY += dodge.dy;
    }

    // Mobility 6: tactical_dash (6s cooldown burst aligned with actual trigger purpose)
    if (tank.stats.badges.has('tactical_dash') && tank.dashCooldown <= 0 && tank.dashTimer <= 0) {
      const dLen = Math.hypot(moveX, moveY);
      let dashDx = 0;
      let dashDy = 0;

      if (dodge.urgentThreat) {
        const dodgeLen = Math.hypot(dodge.dx, dodge.dy);
        if (dodgeLen > 0.1) {
          dashDx = dodge.dx / dodgeLen;
          dashDy = dodge.dy / dodgeLen;
        } else if (dLen > 0.1) {
          dashDx = moveX / dLen;
          dashDy = moveY / dLen;
        }
      } else if (
        this.poisonActive &&
        dist(tank.x, tank.y, this.poisonCenterX, this.poisonCenterY) > this.poisonCurrentRadius - 20 &&
        dLen > 0.1
      ) {
        const toSafeX = this.poisonCenterX - tank.x;
        const toSafeY = this.poisonCenterY - tank.y;
        const toSafeLen = Math.hypot(toSafeX, toSafeY) || 1;
        const moveDotSafe = (moveX * toSafeX + moveY * toSafeY) / (dLen * toSafeLen);
        if (moveDotSafe > 0.25) {
          dashDx = moveX / dLen;
          dashDy = moveY / dLen;
        }
      } else if (dLen > 0.1) {
        let bestChest: ChestEntity | null = null;
        let bestChestDist = 120;
        for (const c of this.chests) {
          const cd = dist(tank.x, tank.y, c.x, c.y);
          if (cd < bestChestDist && cd > 12) {
            bestChestDist = cd;
            bestChest = c;
          }
        }
        if (bestChest) {
          const toChestX = bestChest.x - tank.x;
          const toChestY = bestChest.y - tank.y;
          const moveDotChest = (moveX * toChestX + moveY * toChestY) / (dLen * bestChestDist);
          // Only burn dash for a chest when actually heading toward it
          if (moveDotChest > 0.35) {
            dashDx = moveX / dLen;
            dashDy = moveY / dLen;
          }
        }
      }

      if (dashDx !== 0 || dashDy !== 0) {
        tank.dashDirX = dashDx;
        tank.dashDirY = dashDy;
        tank.dashTimer = 0.22;
        tank.dashCooldown = 6.0;
        this.emitVfx('dash', tank.x, tank.y, { color: tank.color });
      }
    }

    // Compute effective speed/turn modifiers from EMP hit slow & nearby enemy emp_field aura
    let speedMult = 1.0;
    let turnMult = 1.0;
    if (tank.slowTimer > 0 && tank.slowFactor > 0) {
      speedMult *= 1 - tank.slowFactor;
    }
    const inEnemyEmpField = this.tanks.some(
      (o) =>
        o.alive &&
        !this.areAllies(tank, o) &&
        o.stats.badges.has('emp_field') &&
        dist(tank.x, tank.y, o.x, o.y) <= 86,
    );
    if (inEnemyEmpField) {
      const auraSlow = 0.2 * (1 - tank.stats.debuffResist);
      speedMult *= 1 - auraSlow;
      turnMult *= 1 - auraSlow;
    }

    let finalVx = 0;
    let finalVy = 0;
    if (tank.dashTimer > 0) {
      const dashSpeed = tank.stats.moveSpeed * 2.8 * Math.max(0.65, speedMult);
      finalVx = tank.dashDirX * dashSpeed;
      finalVy = tank.dashDirY * dashSpeed;
      tank.angle = Math.atan2(finalVy, finalVx);
    } else {
      const mag = Math.hypot(moveX, moveY);
      if (mag > 0.08) {
        const desiredAngle = Math.atan2(moveY, moveX);
        const diff = angleDiff(tank.angle, desiredAngle);
        const effTurn = tank.stats.turnSpeed * turnMult;
        tank.angle = normalizeAngle(
          tank.angle + clamp(diff, -effTurn * 2.4 * dt, effTurn * 2.4 * dt),
        );
        // Move along desired direction smoothly (slightly penalized when turning sharply)
        const alignFactor = clamp(Math.cos(diff) * 0.4 + 0.65, 0.35, 1.0);
        const nx = moveX / mag;
        const ny = moveY / mag;
        const baseMoveSpeed =
          tank.stats.moveSpeed * speedMult * (tank.lastStandSurgeTimer > 0 ? 1.25 : 1.0);
        const boostRes = this.arenaEvents.evaluateBoostMove(
          tank.id,
          tank.x,
          tank.y,
          nx,
          ny,
          baseMoveSpeed,
          tank.tacticalModule === 'boost_stabilizer',
        );
        finalVx = nx * boostRes.effectiveSpeed * alignFactor;
        finalVy = ny * boostRes.effectiveSpeed * alignFactor;
      }
    }

    tank.vx = finalVx;
    tank.vy = finalVy;

    // Sub-step high-speed dash/boost movement to prevent corner wall tunneling
    const moveSubSteps = tank.dashTimer > 0 || this.arenaEvents.isBoosted(tank.id) ? 2 : 1;
    const subDt = dt / moveSubSteps;
    const pos = { x: tank.x, y: tank.y };
    for (let s = 0; s < moveSubSteps; s++) {
      pos.x += finalVx * subDt;
      pos.y += finalVy * subDt;
      resolveCircleWalls(
        pos,
        GAME_CONSTANTS.TANK_RADIUS,
        WALL_HALF,
        this.maze.walls,
        this.destroyedWalls,
        this.maze.width,
        this.maze.height,
      );
    }
    tank.x = pos.x;
    tank.y = pos.y;

    // One-Way Portal warp check (tank-only, personal cooldown, blocked-exit guard)
    if (this.arenaEvents.hasPortals && tank.alive) {
      const blockers: Array<{ id: string; x: number; y: number; alive?: boolean }> = [
        ...this.tanks,
        ...this.turrets.map((tr) => ({ id: `turret_${tr.id}`, x: tr.x, y: tr.y, alive: true })),
      ];
      const warp = this.arenaEvents.tryWarpTank(tank, blockers);
      if (warp.warped && warp.fromX !== undefined && warp.toX !== undefined) {
        tank.teleportedThisTick = true;
        tank.path = [];
        tank.macroTimer = 0;
        tank.stuckTimer = 0;
        tank.lastProgressPos = { x: tank.x, y: tank.y };
        if (tank.tacticalModule === 'portal_phase_guard' && !tank.tacticalModuleConsumed) {
          tank.tacticalModuleConsumed = true;
          tank.tempShield = Math.max(tank.tempShield, 18);
          tank.tempShieldTimer = Math.max(tank.tempShieldTimer, 3.5);
        }
        this.emitVfx('portal_warp', warp.fromX, warp.fromY!, {
          x2: warp.toX,
          y2: warp.toY!,
          color: '#06B6D4',
          actorId: tank.id,
        });
      }
    }

    // Anti-stuck check if intending to move
    if (!shouldHoldCp && tank.path.length > 0) {
      tank.stuckTimer += dt;
      if (tank.stuckTimer >= 0.65) {
        const moved = dist(tank.x, tank.y, tank.lastProgressPos.x, tank.lastProgressPos.y);
        if (moved < 8) {
          tank.wiggleTimer = 0.25;
          tank.wiggleAngle = tank.angle + (Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2);
          tank.macroTimer = 0;
        }
        tank.lastProgressPos = { x: tank.x, y: tank.y };
        tank.stuckTimer = 0;
      }
    } else {
      tank.stuckTimer = 0;
      tank.lastProgressPos = { x: tank.x, y: tank.y };
    }
  }

  private getPortalPathOptions(tank: TankEntity): PathSearchOptions | undefined {
    if (!this.arenaEvents.canUsePortal(tank.id)) return undefined;
    const portals = this.arenaEvents.getPortals();
    let exitPenaltyCells = 0;
    if (portals.length > 0) {
      const exit = portals[0].exit;
      // Avoid warping outside safe poison zone
      if (this.poisonActive) {
        const dPoison = dist(exit.x, exit.y, this.poisonCenterX, this.poisonCenterY);
        if (dPoison > this.poisonCurrentRadius - 18) {
          return undefined;
        }
      }
      // Penalize exit if enemies are camping right on top of it
      for (const other of this.tanks) {
        if (!other.alive || other.id === tank.id || this.areAllies(tank, other)) continue;
        const dExit = dist(other.x, other.y, exit.x, exit.y);
        if (dExit < 40) return undefined; // occupied exit -> don't route into blocked portal
        if (dExit < 130) exitPenaltyCells += 2.2;
      }
    }
    return { allowPortal: true, portalExitPenaltyCells: exitPenaltyCells };
  }

  private resolveTankPairCollisions(): void {
    const minSep = GAME_CONSTANTS.TANK_RADIUS * 2 + 1;
    const minSepSq = minSep * minSep;
    for (let i = 0; i < this.tanks.length; i++) {
      const a = this.tanks[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < this.tanks.length; j++) {
        const b = this.tanks[j];
        if (!b.alive) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < minSepSq && dSq > 0.001) {
          const d = Math.sqrt(dSq);
          const push = (minSep - d) * 0.5;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
          resolveCircleWalls(a, GAME_CONSTANTS.TANK_RADIUS, WALL_HALF, this.maze.walls, this.destroyedWalls, this.maze.width, this.maze.height);
          resolveCircleWalls(b, GAME_CONSTANTS.TANK_RADIUS, WALL_HALF, this.maze.walls, this.destroyedWalls, this.maze.width, this.maze.height);
        }
      }
    }
  }

  private updateBullets(dt: number): void {
    const surviving: BulletEntity[] = [];

    for (const b of this.bullets) {
      if (b.removed) continue;
      b.age += dt;
      if (b.age > 9.0) {
        if (b.isExplosive) this.triggerExplosion(b, b.x, b.y);
        b.removed = true;
        continue;
      }

      // Ballistics 9: magnetic_curve (after >= 1 bounce, gently curves toward nearby enemy)
      if (b.isHoming && b.bounces >= 1) {
        let bestTarget: TankEntity | null = null;
        let bestDist = 88;
        const curAngle = Math.atan2(b.vy, b.vx);
        for (const t of this.tanks) {
          if (!t.alive) continue;
          if (t.id === b.ownerId) continue;
          if (this.mode === 'team' && b.teamId !== null && b.teamId === t.teamId) continue;
          const d = dist(b.x, b.y, t.x, t.y);
          if (d < bestDist) {
            const toTarget = Math.atan2(t.y - b.y, t.x - b.x);
            if (Math.abs(angleDiff(curAngle, toTarget)) < 1.05) {
              bestDist = d;
              bestTarget = t;
            }
          }
        }
        if (bestTarget) {
          const desired = Math.atan2(bestTarget.y - b.y, bestTarget.x - b.x);
          const diff = angleDiff(curAngle, desired);
          const steer = clamp(diff, -4.4 * dt, 4.4 * dt);
          if (Math.abs(steer) > 0.025) {
            if (!b.actuallyCurved) {
              b.actuallyCurved = true;
              const shooter = this.tankById.get(b.ownerId);
              if (shooter) shooter.badgeMetrics.magneticCurves++;
              this.recordPublicClue(b.ownerId, '磁吸折射');
            }
          }
          const newAngle = curAngle + steer;
          b.vx = Math.cos(newAngle) * b.speed;
          b.vy = Math.sin(newAngle) * b.speed;
        }
      }

      let remDt = dt;
      let alive = true;

      // Sub-step sweeps (handles multiple bounces in tight corners cleanly)
      for (let stepIdx = 0; stepIdx < 4 && remDt > 1e-5 && alive && !b.removed; stepIdx++) {
        const dx = b.vx * remDt;
        const dy = b.vy * remDt;
        const wallHit = sweepBulletAgainstWalls(
          b.x,
          b.y,
          dx,
          dy,
          b.radius,
          WALL_HALF,
          this.maze.walls,
          this.destroyedWalls,
        );
        const segT = wallHit ? wallHit.t : 1;
        const endX = b.x + dx * segT;
        const endY = b.y + dy * segT;

        // Check all tank collisions along segment (b.x, b.y) -> (endX, endY) in exact entry order
        // If a tank triggers phantom_step, keep scanning the remainder of the SAME segment (and still resolve wallHit!)
        let scanX = b.x;
        let scanY = b.y;
        const maxPasses = Math.max(1, this.tanks.length);
        for (let pass = 0; pass < maxPasses && alive && !b.removed; pass++) {
          const hit = this.findTankHitOnSegment(b, scanX, scanY, endX, endY);
          if (!hit) break;

          const { tank: hitTank, t: hitT } = hit;
          // Invulnerable target (e.g. Unyielding Bastion): block all direct hit side-effects,
          // orbit-shield consumption, crit popups, EMP debuffs & blood_surge reload gain.
          if (hitTank.invulnTimer > 0) {
            this.emitVfx('ricochet', hitTank.x, hitTank.y, {
              color: '#3B82F6',
              actorId: b.ownerId,
              targetId: hitTank.id,
            });
            if (b.isExplosive) {
              this.triggerExplosion(b, hitTank.x, hitTank.y, hitTank.id);
            }
            if (b.isSniperBeam && (b.pierceRemaining ?? 0) > 0) {
              b.pierceRemaining = (b.pierceRemaining ?? 1) - 1;
              if (!b.ignoredTankIds) b.ignoredTankIds = new Set();
              b.ignoredTankIds.add(hitTank.id);
              scanX = scanX + (endX - scanX) * hitT;
              scanY = scanY + (endY - scanY) * hitT;
              continue;
            }
            alive = false;
            b.removed = true;
            break;
          }

          // Mobility 9: phantom_step (immune to 1 NON-EXPLOSIVE direct hit every 5s)
          if (
            !b.isExplosive &&
            hitTank.stats.badges.has('phantom_step') &&
            hitTank.phantomCooldown <= 0
          ) {
            hitTank.phantomCooldown = 5.0;
            hitTank.badgeMetrics.phantomDodges++;
            this.recordPublicClue(hitTank.id, '残影滑步');
            if (!b.ignoredTankIds) b.ignoredTankIds = new Set();
            b.ignoredTankIds.add(hitTank.id);
            this.emitVfx('phantom_dodge', hitTank.x, hitTank.y, {
              color: hitTank.color,
              text: '残影闪避!',
              actorId: hitTank.id,
              targetId: hitTank.id,
            });
            // Advance scan origin to entry point and continue checking tanks behind & wall hit
            scanX = scanX + (endX - scanX) * hitT;
            scanY = scanY + (endY - scanY) * hitT;
            continue;
          }

          // Engineering 6: orbit_shield blocks 1 incoming enemy bullet
          // (sniper beam breaks shield and deals 50% base damage ONLY to this shielded target, not rear targets)
          let directDamageScale = 1.0;
          if (
            hitTank.orbitShieldReady &&
            hitTank.id !== b.ownerId &&
            !(this.mode === 'team' && b.teamId !== null && b.teamId === hitTank.teamId)
          ) {
            hitTank.orbitShieldReady = false;
            hitTank.orbitShieldCooldown =
              GAME_CONSTANTS.ORBIT_SHIELD_BASE_CD_SEC * hitTank.stats.gadgetCdMult;
            hitTank.badgeMetrics.orbitBlocks++;
            this.recordPublicClue(hitTank.id, '旋转能量盾');
            this.emitVfx('shield_block', hitTank.x, hitTank.y, {
              color: '#EA580C',
              text: b.isSniperBeam ? '破盾穿透!' : '能量盾格挡!',
              actorId: hitTank.id,
              targetId: hitTank.id,
            });
            if (!b.isSniperBeam) {
              alive = false;
              b.removed = true;
              break;
            }
            directDamageScale = 0.5;
          }

          const impactX = scanX + (endX - scanX) * hitT;
          const impactY = scanY + (endY - scanY) * hitT;
          const hitSubT = clamp(1 - (remDt * (1 - segT * hitT)) / Math.max(1e-5, dt), 0, 1);
          this.pendingBulletEvents.push({
            bulletId: b.id,
            subT: Math.round(hitSubT * 1000) / 1000,
            x: Math.round(impactX * 10) / 10,
            y: Math.round(impactY * 10) / 10,
            kind: 'hit',
            ownerId: b.ownerId,
            targetId: hitTank.id,
            bounces: b.bounces,
          });
          if (b.tracePoints && b.tracePoints.length < 8) {
            b.tracePoints.push({ x: Math.round(impactX * 10) / 10, y: Math.round(impactY * 10) / 10 });
          }

          this.applyBulletDirectHit(b, hitTank, directDamageScale);
          if (b.isExplosive) {
            this.triggerExplosion(b, hitTank.x, hitTank.y, hitTank.id);
          }

          // Precision 9: piercing_sniper can pierce 1 enemy tank and keep flying!
          if (b.isSniperBeam && (b.pierceRemaining ?? 0) > 0) {
            b.pierceRemaining = (b.pierceRemaining ?? 1) - 1;
            const shooter = this.tankById.get(b.ownerId);
            if (shooter) shooter.badgeMetrics.sniperPierces++;
            if (!b.ignoredTankIds) b.ignoredTankIds = new Set();
            b.ignoredTankIds.add(hitTank.id);
            scanX = impactX;
            scanY = impactY;
            continue;
          }

          alive = false;
          b.removed = true;
          break;
        }

        // Check intact neutral Energy Canisters along segment
        if (alive && !b.removed && this.arenaEvents.hasCanisters) {
          const primeEv = this.arenaEvents.hitCanisterByBullet(
            b.x,
            b.y,
            endX,
            endY,
            b.radius,
            b.ownerId,
          );
          if (primeEv) {
            this.lastCombatOrCapSec = this.elapsedSec;
            this.emitVfx('canister_prime', primeEv.x, primeEv.y, {
              radius: ENERGY_CANISTER_CONSTANTS.BLAST_RADIUS,
              color: '#F43F5E',
              text: '罐体引燃!',
              actorId: b.ownerId,
            });
            alive = false;
            b.removed = true;
            break;
          }
        }

        // Check enemy mini-turret collisions along segment
        if (alive && !b.removed && this.turrets.length > 0) {
          for (let ti = this.turrets.length - 1; ti >= 0; ti--) {
            const tr = this.turrets[ti];
            if (tr.ownerId === b.ownerId) continue;
            if (this.mode === 'team' && b.teamId !== null && b.teamId === tr.teamId) continue;
            const entryT = intersectSegmentCircle(
              b.x,
              b.y,
              endX - b.x,
              endY - b.y,
              tr.x,
              tr.y,
              tr.radius + b.radius,
            );
            if (entryT !== null) {
              tr.hp -= b.baseDamage;
              this.emitVfx('ricochet', tr.x, tr.y, { color: tr.color });
              if (tr.hp <= 0) {
                this.emitVfx('explosion', tr.x, tr.y, { radius: 26, color: tr.color, text: '炮台摧毁' });
                this.turrets.splice(ti, 1);
              }
              alive = false;
              b.removed = true;
              break;
            }
          }
        }

        if (!alive || b.removed) break;

        if (wallHit) {
          b.x = wallHit.x + wallHit.nx * 0.4;
          b.y = wallHit.y + wallHit.ny * 0.4;
          remDt *= 1 - segT;
          const wallSubT = clamp(1 - remDt / Math.max(1e-5, dt), 0, 1);

          // Firepower 9: wall_breaker destroys destructible internal maze walls!
          if (b.isWallBreaker && wallHit.wall.destructible) {
            this.destroyedWalls.add(wallHit.wall.id);
            this.arenaEvents.clearFragileWall(wallHit.wall.id);
            this.pathfinder.openWall(wallHit.wall.id);
            const shooter = this.tankById.get(b.ownerId);
            if (shooter) shooter.wallsBroken++;
            this.pendingBulletEvents.push({
              bulletId: b.id,
              subT: Math.round(wallSubT * 1000) / 1000,
              x: Math.round(b.x * 10) / 10,
              y: Math.round(b.y * 10) / 10,
              kind: 'wall_break',
              ownerId: b.ownerId,
              bounces: b.bounces,
            });
            this.emitVfx('wall_break', (wallHit.wall.x1 + wallHit.wall.x2) / 2, (wallHit.wall.y1 + wallHit.wall.y2) / 2, {
              color: '#F97316',
              actorId: b.ownerId,
            });
            if (b.isExplosive) {
              this.triggerExplosion(b, b.x, b.y);
            }
            alive = false;
            b.removed = true;
            break;
          }

          // Arena Rule: Absorber Wall swallows normal/homing/sniper/HE shells cleanly (no bounce, no HE splash)
          if (this.absorberWalls.has(wallHit.wall.id)) {
            this.pendingBulletEvents.push({
              bulletId: b.id,
              subT: Math.round(wallSubT * 1000) / 1000,
              x: Math.round(b.x * 10) / 10,
              y: Math.round(b.y * 10) / 10,
              kind: 'absorb',
              ownerId: b.ownerId,
              bounces: b.bounces,
            });
            this.emitVfx('wall_absorb', b.x, b.y, {
              color: '#6366F1',
              actorId: b.ownerId,
            });
            alive = false;
            b.removed = true;
            break;
          }

          // Arena Rule: Fragile Wall crumbles after 3 normal shell hits (fragile_breach counts first hit as 2!)
          if (this.arenaEvents.hasFragileWalls && wallHit.wall.destructible) {
            const wallShooter = this.tankById.get(b.ownerId);
            let hitWeight = 1;
            if (
              wallShooter &&
              wallShooter.tacticalModule === 'fragile_breach' &&
              !wallShooter.tacticalModuleConsumed &&
              this.arenaEvents.isFragileWall(wallHit.wall.id)
            ) {
              wallShooter.tacticalModuleConsumed = true;
              hitWeight = 2;
            }
            const fragileRes = this.arenaEvents.recordFragileWallHit(wallHit.wall.id, hitWeight);
            if (fragileRes.isFragile) {
              const midX = (wallHit.wall.x1 + wallHit.wall.x2) / 2;
              const midY = (wallHit.wall.y1 + wallHit.wall.y2) / 2;
              if (fragileRes.broken) {
                this.destroyedWalls.add(wallHit.wall.id);
                this.pathfinder.openWall(wallHit.wall.id);
                const shooter = this.tankById.get(b.ownerId);
                if (shooter) {
                  shooter.wallsBroken++;
                  shooter.lastFragileBreakAt = this.elapsedSec;
                }
                this.pendingBulletEvents.push({
                  bulletId: b.id,
                  subT: Math.round(wallSubT * 1000) / 1000,
                  x: Math.round(b.x * 10) / 10,
                  y: Math.round(b.y * 10) / 10,
                  kind: 'wall_break',
                  ownerId: b.ownerId,
                  bounces: b.bounces,
                });
                this.emitVfx('wall_break', midX, midY, {
                  color: '#D97706',
                  actorId: b.ownerId,
                  text: '脆墙坍塌',
                });
                if (b.isExplosive) {
                  this.triggerExplosion(b, b.x, b.y);
                }
                alive = false;
                b.removed = true;
                break;
              } else {
                this.emitVfx('fragile_crack', midX, midY, {
                  color: '#D97706',
                  actorId: b.ownerId,
                });
              }
            }
          }

          b.bounces++;
          if (b.bounces > b.maxBounces) {
            if (b.isExplosive) {
              this.triggerExplosion(b, b.x, b.y);
            }
            alive = false;
            b.removed = true;
            break;
          }

          if (b.tracePoints && b.tracePoints.length < 8) {
            b.tracePoints.push({ x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 10) / 10 });
          }
          this.pendingBulletEvents.push({
            bulletId: b.id,
            subT: Math.round(wallSubT * 1000) / 1000,
            x: Math.round(b.x * 10) / 10,
            y: Math.round(b.y * 10) / 10,
            kind: 'bounce',
            ownerId: b.ownerId,
            bounces: b.bounces,
          });

          // After bouncing off a wall, only keep ignoring tanks still overlapping the bullet
          if (b.ignoredTankIds && b.ignoredTankIds.size > 0) {
            for (const ignoredId of Array.from(b.ignoredTankIds)) {
              const t = this.tankById.get(ignoredId);
              if (!t || !t.alive || dist(b.x, b.y, t.x, t.y) > t.effectiveRadius + b.radius + 1) {
                b.ignoredTankIds.delete(ignoredId);
              }
            }
          }

          // Reflect velocity
          const dot = b.vx * wallHit.nx + b.vy * wallHit.ny;
          b.vx = b.vx - 2 * dot * wallHit.nx;
          b.vy = b.vy - 2 * dot * wallHit.ny;
          this.emitVfx('ricochet', b.x, b.y, { color: b.color, actorId: b.ownerId });
        } else {
          b.x = endX;
          b.y = endY;
          remDt = 0;
        }
      }

      if (alive && !b.removed) surviving.push(b);
    }

    // Filter out bullets marked removed mid-tick (e.g. by Unyielding Bastion triggered by a later bullet)
    this.bullets = surviving.filter((b) => !b.removed);
  }

  private findTankHitOnSegment(
    b: BulletEntity,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
  ): { tank: TankEntity; t: number } | null {
    const segDx = x2 - x1;
    const segDy = y2 - y1;

    let bestTank: TankEntity | null = null;
    let bestT = Infinity;

    for (const t of this.tanks) {
      if (!t.alive) continue;
      if (b.ignoredTankIds?.has(t.id)) continue;
      // Friendly fire OFF in Team mode
      if (t.id !== b.ownerId && this.mode === 'team' && b.teamId !== null && b.teamId === t.teamId) {
        continue;
      }
      // Self-damage rules: brief muzzle grace (0.16s); Armor 3 blast_liner reduces self-damage by 70% in applyDamage
      if (t.id === b.ownerId) {
        if (b.age < GAME_CONSTANTS.SELF_DAMAGE_GRACE_SEC && b.bounces === 0) continue;
      }

      const hitR = t.effectiveRadius + b.radius;
      const entryT = intersectSegmentCircle(x1, y1, segDx, segDy, t.x, t.y, hitR);
      if (entryT === null) continue;
      if (
        entryT < bestT - 1e-6 ||
        (Math.abs(entryT - bestT) <= 1e-6 && bestTank !== null && t.id < bestTank.id)
      ) {
        bestT = entryT;
        bestTank = t;
      }
    }

    return bestTank ? { tank: bestTank, t: bestT } : null;
  }

  private applyBulletDirectHit(b: BulletEntity, target: TankEntity, damageScale = 1.0): void {
    if (!target.alive || target.invulnTimer > 0) return;
    const shooter = this.tankById.get(b.ownerId);
    let dmg = b.baseDamage * damageScale;
    // Ballistics 6: ricochet_amp (+25% per bounce, max 3 stacks)
    if (b.ricochetAmp && b.bounces > 0) {
      dmg *= 1 + (this.tuning?.ricochetBonus ?? 0.25) * Math.min(b.bounces, 3);
      if (shooter && shooter.id !== target.id) shooter.badgeMetrics.ricochetAmpHits++;
    }
    if (b.actuallyCurved && shooter && shooter.id !== target.id) {
      shooter.badgeMetrics.magneticHits++;
    }
    if (b.isSniperBeam && shooter && shooter.id !== target.id) {
      shooter.badgeMetrics.sniperHits++;
    }
    if (b.isTurretShot && shooter && shooter.id !== target.id) {
      shooter.badgeMetrics.turretHits++;
      this.recordPublicClue(shooter.id, '迷你哨戒');
    }
    // Firepower 3: armor_piercing (+5% target max HP)
    if (b.armorPiercing) {
      const apBonus = target.maxHp * 0.05;
      dmg += apBonus;
      if (shooter && shooter.id !== target.id) {
        shooter.badgeMetrics.armorPiercingBonus += apBonus;
      }
    }

    // Precision: critical strike + Weakpoint Crit (6 pts: 1.6x, 2x crit chance on capturing or >=70% HP targets)
    let isCrit = false;
    if (shooter && !b.isTurretShot && shooter.id !== target.id && shooter.stats.critChance > 0) {
      let chance = shooter.stats.critChance;
      if (shooter.stats.badges.has('weakpoint_crit')) {
        const isCapping = this.checkpoints.some(
          (cp) => dist(target.x, target.y, cp.x, cp.y) <= cp.radius + 6,
        );
        if (isCapping || target.hp / target.maxHp >= 0.7) {
          chance = Math.min(0.95, chance * 2.0);
        }
      }
      if (Math.random() < chance) {
        isCrit = true;
        b.isCrit = true;
        const beforeCrit = dmg;
        dmg *= shooter.stats.critMult;
        shooter.badgeMetrics.critCount++;
        shooter.badgeMetrics.critBonusDamage += dmg - beforeCrit;
      }
    }

    // EMP: base hit slow + Disrupt Shock (3 pts: push back capture progress 25% & slow reload)
    if (shooter && !b.isTurretShot && shooter.id !== target.id && !this.areAllies(shooter, target)) {
      if (shooter.stats.hitSlowPct > 0) {
        const effSlow = shooter.stats.hitSlowPct * (1 - target.stats.debuffResist);
        target.slowFactor = Math.max(target.slowFactor, effSlow);
        target.slowTimer = Math.max(target.slowTimer, 1.2);
      }
      if (shooter.stats.badges.has('disrupt_shock')) {
        target.reloadSlowTimer = Math.max(target.reloadSlowTimer, 1.2 * (1 - target.stats.debuffResist));
        if (target.disruptCooldown <= 0) {
          for (const cp of this.checkpoints) {
            if (
              cp.progress > 0 &&
              dist(target.x, target.y, cp.x, cp.y) <= cp.radius + 6 &&
              cp.capturingOwner === this.ownerKeyOf(target)
            ) {
              cp.progress = Math.max(0, cp.progress - 0.25);
              target.disruptCooldown = 0.6;
              shooter.badgeMetrics.empDisrupts++;
              this.recordPublicClue(shooter.id, '震荡打断');
              this.emitVfx('emp_pulse', cp.x, cp.y, {
                radius: 26,
                color: '#06B6D4',
                text: '打断打卡 -25%',
                actorId: shooter.id,
                targetId: target.id,
                subKind: 'emp_disrupt',
              });
              break;
            }
          }
        }
      }

      // Sustain 9: blood_surge (hits slightly accelerate current ammo reload)
      if (shooter.alive && shooter.stats.badges.has('blood_surge') && shooter.ammo < shooter.maxAmmo) {
        shooter.reloadTimer += shooter.stats.reloadInterval * 0.14;
        if (shooter.reloadTimer >= shooter.stats.reloadInterval) {
          shooter.reloadTimer -= shooter.stats.reloadInterval;
          shooter.ammo++;
          if (shooter.ammo >= shooter.maxAmmo) shooter.reloadTimer = 0;
        }
      }
      // Tactical Module: underdog_counter (once per round: direct hit on >70% HP enemy deals +14 dmg)
      if (
        !b.isTurretShot &&
        b.bounces === 0 &&
        shooter.tacticalModule === 'underdog_counter' &&
        !shooter.tacticalModuleConsumed &&
        target.hp > target.maxHp * 0.7
      ) {
        shooter.tacticalModuleConsumed = true;
        dmg += 14;
        this.emitVfx('crit_hit', target.x, target.y, {
          color: '#E11D48',
          text: '绝境反击 +14',
          actorId: shooter.id,
          targetId: target.id,
        });
      }
    }

    const kind = b.isTurretShot ? 'turret' : b.isSniperBeam ? 'sniper' : 'direct';
    this.applyDamage(target, dmg, b.ownerId, {
      kind,
      bounces: b.bounces,
      ignoreOverhealShield: Boolean(b.isSniperBeam),
      isCrit,
      tracePoints: b.tracePoints,
    });
  }

  private healTank(
    tank: TankEntity,
    amount: number,
    allowOverheal: boolean,
  ): { hpGained: number; shieldGained: number } {
    if (!tank.alive || amount <= 0) return { hpGained: 0, shieldGained: 0 };
    const missing = Math.max(0, tank.maxHp - tank.hp);
    const toHp = Math.min(missing, amount);
    tank.hp += toHp;
    const overflow = amount - toHp;
    let shieldGained = 0;
    if (allowOverheal && overflow > 0 && tank.stats.badges.has('overheal_siphon')) {
      const prevShield = tank.overhealShield;
      tank.overhealShield = Math.min(35, tank.overhealShield + overflow);
      shieldGained = Math.max(0, tank.overhealShield - prevShield);
    }
    return { hpGained: toHp, shieldGained };
  }

  private updateMinesAndTurrets(dt: number): void {
    // 1. Update proximity mines using a stable reverse ID snapshot so mid-loop deaths
    // (which filter owner mines in applyDamage) can never invalidate indices or leave exploded mines behind.
    const mineIds = this.mines.map((m) => m.id).reverse();
    for (const mineId of mineIds) {
      const idx = this.mines.findIndex((item) => item.id === mineId);
      if (idx === -1) continue;
      const m = this.mines[idx];
      if (m.armTimer > 0) {
        m.armTimer = Math.max(0, m.armTimer - dt);
        continue;
      }
      const triggerTank = this.tanks.find(
        (t) =>
          t.alive &&
          t.id !== m.ownerId &&
          !(this.mode === 'team' && m.teamId !== null && m.teamId === t.teamId) &&
          dist(t.x, t.y, m.x, m.y) <= m.radius + t.effectiveRadius &&
          hasLineOfSight(
            m.x,
            m.y,
            t.x,
            t.y,
            this.maze.walls,
            this.destroyedWalls,
            WALL_HALF,
          ),
      );
      if (triggerTank) {
        // Remove triggered mine BEFORE applyDamage so owner deaths or re-filtering never leave a ghost mine
        this.mines.splice(idx, 1);
        const blastR = 44;
        this.emitVfx('mine_boom', m.x, m.y, {
          radius: blastR,
          color: '#EA580C',
          text: '地雷触发!',
          actorId: m.ownerId,
          targetId: triggerTank.id,
        });
        for (const t of this.tanks) {
          if (!t.alive) continue;
          if (t.id === m.ownerId) continue;
          if (this.mode === 'team' && m.teamId !== null && m.teamId === t.teamId) continue;
          if (
            dist(t.x, t.y, m.x, m.y) <= blastR + t.effectiveRadius &&
            hasLineOfSight(
              m.x,
              m.y,
              t.x,
              t.y,
              this.maze.walls,
              this.destroyedWalls,
              WALL_HALF,
            )
          ) {
            if (t.invulnTimer <= 0) {
              const slow = 0.3 * (1 - t.stats.debuffResist);
              t.slowFactor = Math.max(t.slowFactor, slow);
              t.slowTimer = Math.max(t.slowTimer, 1.5);
            }
            this.applyDamage(t, m.damage, m.ownerId, { kind: 'mine' });
          }
        }
      }
    }

    // 2. Update mini sentry turrets (iterate over snapshot for defensive safety)
    for (const tr of [...this.turrets]) {
      tr.lifeRemaining -= dt;
      if (tr.lifeRemaining <= 0) {
        const idx = this.turrets.findIndex((item) => item.id === tr.id);
        if (idx >= 0) {
          this.turrets.splice(idx, 1);
          this.emitVfx('ricochet', tr.x, tr.y, { color: tr.color, text: '炮台到期' });
        }
        continue;
      }
      if (tr.fireCooldown > 0) tr.fireCooldown = Math.max(0, tr.fireCooldown - dt);
      let nearestEnemy: TankEntity | null = null;
      let nearestDist = 215;
      for (const t of this.tanks) {
        if (!t.alive) continue;
        if (t.id === tr.ownerId) continue;
        if (this.mode === 'team' && tr.teamId !== null && tr.teamId === t.teamId) continue;
        const d = dist(tr.x, tr.y, t.x, t.y);
        if (d > nearestDist) continue;
        if (
          hasLineOfSight(
            tr.x,
            tr.y,
            t.x,
            t.y,
            this.maze.walls,
            this.destroyedWalls,
            WALL_HALF,
          )
        ) {
          nearestDist = d;
          nearestEnemy = t;
        }
      }
      if (nearestEnemy) {
        const desired = Math.atan2(nearestEnemy.y - tr.y, nearestEnemy.x - tr.x);
        const diff = angleDiff(tr.turretAngle, desired);
        tr.turretAngle = normalizeAngle(tr.turretAngle + clamp(diff, -6 * dt, 6 * dt));
        if (Math.abs(diff) < 0.2 && tr.fireCooldown <= 0) {
          tr.fireCooldown = 1.05;
          const cos = Math.cos(tr.turretAngle);
          const sin = Math.sin(tr.turretAngle);
          const speed = 275;
          const tsx = tr.x + cos * (tr.radius + 4);
          const tsy = tr.y + sin * (tr.radius + 4);
          this.bullets.push({
            id: this.nextBulletId++,
            ownerId: tr.ownerId,
            teamId: tr.teamId,
            color: tr.color,
            x: tsx,
            y: tsy,
            vx: cos * speed,
            vy: sin * speed,
            speed,
            radius: 3.6,
            baseDamage: tr.damage,
            bounces: 0,
            maxBounces: 0,
            age: 0,
            isWallBreaker: false,
            isExplosive: false,
            isHoming: false,
            ricochetAmp: false,
            armorPiercing: false,
            isTurretShot: true,
            tracePoints: [{ x: Math.round(tsx * 10) / 10, y: Math.round(tsy * 10) / 10 }],
          });
          this.emitVfx('fire', tsx, tsy, {
            color: tr.color,
            actorId: tr.ownerId,
          });
        }
      }
    }
  }

  private triggerExplosion(b: BulletEntity, x: number, y: number, excludeTankId?: string): void {
    const splashRadius = 42;
    this.emitVfx('explosion', x, y, { radius: splashRadius, color: '#F97316', actorId: b.ownerId });
    this.recordPublicClue(b.ownerId, '高爆溅射');

    for (const t of this.tanks) {
      if (!t.alive || t.id === excludeTankId) continue;
      if (t.id !== b.ownerId && this.mode === 'team' && b.teamId !== null && b.teamId === t.teamId) {
        continue;
      }
      const d = dist(x, y, t.x, t.y);
      if (d <= splashRadius + t.effectiveRadius) {
        const falloff = clamp(1 - d / (splashRadius + t.effectiveRadius), 0.35, 1.0);
        // Same-window splash decay prevents fan-barrage + HE from triple-nuking one target simultaneously
        const repeatedSplash =
          t.lastSplashOwnerId === b.ownerId && this.elapsedSec - t.lastSplashTime < 0.08;
        const decay = repeatedSplash ? 0.4 : 1.0;
        t.lastSplashOwnerId = b.ownerId;
        t.lastSplashTime = this.elapsedSec;
        const splashDmg = b.baseDamage * 0.35 * falloff * decay;
        this.applyDamage(t, splashDmg, b.ownerId, { kind: 'splash', bounces: b.bounces });
      }
    }
  }

  private considerHighlight(candidate: RoundHighlightMeta): void {
    if (
      !this.bestHighlight ||
      candidate.weight > this.bestHighlight.weight ||
      (candidate.weight === this.bestHighlight.weight &&
        candidate.timestampSec >= this.bestHighlight.timestampSec)
    ) {
      this.bestHighlight = candidate;
    }
  }

  private applyDamage(
    target: TankEntity,
    amount: number,
    attackerId: string | null,
    source: {
      kind: 'direct' | 'splash' | 'poison' | 'mine' | 'turret' | 'sniper' | 'hazard' | 'canister';
      bounces?: number;
      ignoreOverhealShield?: boolean;
      isCrit?: boolean;
      tracePoints?: Array<{ x: number; y: number }>;
      isTeamAccident?: boolean;
      accidentTriggerName?: string;
    },
  ): void {
    const isPoison = source.kind === 'poison';
    const isHazard = source.kind === 'hazard';
    const isCanister = source.kind === 'canister';
    if (!target.alive) return;
    if (!isPoison && target.invulnTimer > 0) return;

    let dmg = Math.max(0, amount);
    if (isPoison && target.stats.poisonResistPct > 0) {
      dmg *= 1 - target.stats.poisonResistPct;
    } else if (!isPoison && !isHazard && !isCanister) {
      // Engineering composite armor DR (+0.8%/pt, ignores piercing sniper half)
      if (target.stats.engineeringDamageResistPct > 0) {
        const dr = source.kind === 'sniper'
          ? target.stats.engineeringDamageResistPct * 0.5
          : target.stats.engineeringDamageResistPct;
        dmg *= 1 - dr;
      }
      // Armor 3 blast_liner: 70% self-ricochet / self-splash damage reduction
      if (attackerId === target.id && target.stats.badges.has('blast_liner')) {
        dmg *= 0.3;
      }
    }

    // Absorb non-poison damage with Temporary Tactical Shield first, then Overheal Siphon shield
    let absorbed = 0;
    if (!isPoison && target.tempShield > 0 && dmg > 0) {
      const tempAbs = Math.min(target.tempShield, dmg);
      target.tempShield -= tempAbs;
      if (target.tempShield <= 0.01) {
        target.tempShield = 0;
        target.tempShieldTimer = 0;
      }
      absorbed += tempAbs;
      dmg -= tempAbs;
    }
    if (!isPoison && !source.ignoreOverhealShield && target.overhealShield > 0 && dmg > 0) {
      const ovAbs = Math.min(target.overhealShield, dmg);
      target.overhealShield -= ovAbs;
      target.badgeMetrics.overhealAbsorbed += ovAbs;
      absorbed += ovAbs;
      dmg -= ovAbs;
    }

    const prevHp = target.hp;
    const willTriggerBastion =
      !isPoison &&
      target.hp - dmg <= 0 &&
      target.stats.badges.has('unyielding_bastion') &&
      !target.bastionUsed;
    const effectiveDmg = willTriggerBastion
      ? Math.max(0, prevHp - 1)
      : Math.min(prevHp, dmg);
    const totalShownDmg = effectiveDmg + absorbed;
    const attacker = attackerId ? this.tankById.get(attackerId) : null;

    const logCause: KillCause = isPoison
      ? 'poison'
      : isHazard
        ? 'hazard'
        : isCanister
          ? 'canister'
          : attacker && attacker.id === target.id
            ? source.kind === 'splash'
              ? 'self_splash'
              : 'self_ricochet'
            : source.kind === 'mine'
              ? 'mine'
              : source.kind === 'turret'
                ? 'turret'
                : source.kind === 'sniper'
                  ? 'sniper'
                  : source.kind === 'splash'
                    ? 'splash'
                    : (source.bounces ?? 0) >= 1
                      ? 'ricochet'
                      : 'direct';

    if (effectiveDmg > 0) {
      target.damageTakenHp += effectiveDmg;
      target.damageTakenByCause[logCause] =
        (target.damageTakenByCause[logCause] ?? 0) + effectiveDmg;
    }
    if (absorbed > 0) {
      target.damageBlockedShield += absorbed;
    }

    if (totalShownDmg > 0) {
      target.damageLog.push({
        time: this.elapsedSec,
        sourceId: isPoison
          ? 'poison'
          : isHazard
            ? 'hazard'
            : isCanister && !attacker
              ? 'canister'
              : (attacker?.id ?? 'unknown'),
        sourceName: isPoison
          ? '迷宫毒圈'
          : isHazard
            ? '过载地板'
            : isCanister
              ? source.isTeamAccident
                ? `能量罐环境事故(${source.accidentTriggerName ?? '友方'})`
                : attacker
                  ? `${attacker.name} 引爆能量罐`
                  : '连锁能量罐'
              : attacker?.id === target.id
                ? '自身反弹/溅射'
                : (attacker?.name ?? '未知'),
        color: isPoison
          ? '#16A34A'
          : isHazard
            ? '#EA580C'
            : isCanister
              ? '#E11D48'
              : (attacker?.color ?? '#64748b'),
        amount: totalShownDmg,
        cause: logCause,
      });
      while (target.damageLog[0].time < this.elapsedSec - 5) target.damageLog.shift();
    }

    if (source.isCrit && totalShownDmg >= 0.5) {
      const shownCrit = Math.round(effectiveDmg > 0 ? effectiveDmg : absorbed);
      this.emitVfx('crit_hit', target.x, target.y, {
        color: '#F59E0B',
        text: absorbed > 0 && effectiveDmg <= 0.5 ? `暴击破盾 ${shownCrit}!` : `暴击 ${shownCrit}!`,
        actorId: attackerId ?? undefined,
        targetId: target.id,
      });
    } else if (!isPoison && source.kind !== 'splash' && totalShownDmg >= 1) {
      // Dedicated regular hit VFX for crisp focus-prioritized metallic audio feedback
      this.emitVfx('hit', target.x, target.y, {
        color: attacker?.color ?? '#64748b',
        actorId: attackerId ?? undefined,
        targetId: target.id,
      });
    }

    if (!isPoison && attacker && attacker.id !== target.id) {
      attacker.damageDealt += effectiveDmg;
      if (source.kind === 'mine') {
        attacker.badgeMetrics.mineHits++;
        this.recordPublicClue(attacker.id, '感应地雷');
      }
      if (!this.areAllies(attacker, target)) {
        target.recentDamagers.set(attacker.id, this.elapsedSec);
        // Sustain: lifesteal (+3%/pt; doubled under 40% HP with blood_surge)
        if (attacker.alive && attacker.stats.lifestealPct > 0 && effectiveDmg > 0) {
          const surgeMult =
            attacker.stats.badges.has('blood_surge') && attacker.hp / attacker.maxHp < 0.4
              ? 2.0
              : 1.0;
          const healAmt = effectiveDmg * attacker.stats.lifestealPct * surgeMult;
          const healed = this.healTank(attacker, healAmt, true);
          attacker.badgeMetrics.lifestealHealed += healed.hpGained + healed.shieldGained;
        }
      }
    }

    target.hp -= dmg;
    target.lastDamageTime = this.elapsedSec;
    if (!isPoison) {
      target.lastHitTime = this.elapsedSec;
    }

    if (target.hp <= 0) {
      // Armor 9: unyielding_bastion (once per round: lock 1 HP, 1.25s invuln, clear enemy bullets)
      if (!isPoison && target.stats.badges.has('unyielding_bastion') && !target.bastionUsed) {
        target.bastionUsed = true;
        target.bastionTriggered = true;
        target.badgeMetrics.bastionAt = this.elapsedSec;
        this.recordPublicClue(target.id, '不屈壁垒');
        target.hp = 1;
        target.invulnTimer = 1.25;
        // Mark enemy bullets within 95px for removal (safe mid-updateBullets traversal in any order)
        let cleared = 0;
        for (const bul of this.bullets) {
          if (bul.removed) continue;
          if (bul.ownerId === target.id) continue;
          if (this.mode === 'team' && bul.teamId !== null && bul.teamId === target.teamId) continue;
          if (dist(bul.x, bul.y, target.x, target.y) <= 95) {
            bul.removed = true;
            cleared++;
          }
        }
        target.badgeMetrics.bastionBulletsCleared += cleared;
        this.emitVfx('shield_pop', target.x, target.y, {
          radius: 95,
          color: '#3B82F6',
          text: cleared > 0 ? `不屈壁垒 · 清${cleared}弹!` : '不屈壁垒!',
          actorId: target.id,
          targetId: target.id,
        });
        return;
      }

      // Tank eliminated!
      target.hp = 0;
      target.overhealShield = 0;
      target.tempShield = 0;
      target.tempShieldTimer = 0;
      target.resupplyBuffTimer = 0;
      target.pulseCoreTimer = 0;
      target.alive = false;
      target.eliminatedAt = this.elapsedSec;
      // Owner death immediately self-destructs its deployed mines & mini turret
      this.mines = this.mines.filter((m) => m.ownerId !== target.id);
      this.turrets = this.turrets.filter((tr) => tr.ownerId !== target.id);

      this.wrecks.push({
        x: Math.round(target.x * 10) / 10,
        y: Math.round(target.y * 10) / 10,
        angle: Math.round(target.angle * 1000) / 1000,
        color: target.color,
      });
      const isSelfKillNow = !isPoison && Boolean(attacker && attacker.id === target.id);
      this.emitVfx('kill', target.x, target.y, {
        color: target.color,
        radius: 34,
        actorId: !isPoison && attacker && attacker.id !== target.id ? attacker.id : undefined,
        targetId: target.id,
        subKind: isSelfKillNow ? 'self_kill' : undefined,
      });

      const killerId = !isPoison && attacker && attacker.id !== target.id ? attacker.id : null;
      // Record assists: all distinct enemy tanks that damaged target within ASSIST_WINDOW_SEC (5s)
      for (const [dmgId, ts] of target.recentDamagers.entries()) {
        if (dmgId === killerId) continue;
        if (this.elapsedSec - ts <= GAME_CONSTANTS.ASSIST_WINDOW_SEC) {
          const assister = this.tankById.get(dmgId);
          if (assister && !this.areAllies(assister, target)) {
            assister.assistsThisRound++;
          }
        }
      }

      const bounces = source.bounces ?? 0;
      if (isPoison) {
        target.deathCause = 'poison';
        this.addFeed(`${target.name} 被毒圈淘汰`, '#16A34A', {
          kind: 'kill',
          targetId: target.id,
          cause: 'poison',
        });
      } else if (isHazard) {
        target.deathCause = 'hazard';
        this.addFeed(`${target.name} 被过载地板击毁！`, '#EA580C', {
          kind: 'hazard',
          targetId: target.id,
          cause: 'hazard',
        });
        this.considerHighlight({
          kind: 'hazard_reversal',
          weight: 90,
          title: '过载区致命逆转',
          subtitle: `${target.name} 误入过载地板被当场引爆`,
          timestampSec: Math.round(this.elapsedSec * 10) / 10,
          actorId: target.id,
          actorName: target.name,
          actorColor: '#EA580C',
          victimName: target.name,
        });
      } else if (isCanister && (!attacker || attacker.id === target.id || source.isTeamAccident)) {
        target.deathCause = 'canister';
        const accidentText = source.isTeamAccident
          ? `${target.name} 卷入能量罐环境事故（${source.accidentTriggerName ?? '友方'}误引）`
          : `${target.name} 被连锁能量罐炸毁！`;
        this.addFeed(accidentText, '#E11D48', {
          kind: 'hazard',
          targetId: target.id,
          cause: 'canister',
        });
        this.considerHighlight({
          kind: 'hazard_reversal',
          weight: 90,
          title: source.isTeamAccident ? '能量罐意外事故' : '连锁能量罐爆破',
          subtitle: accidentText,
          timestampSec: Math.round(this.elapsedSec * 10) / 10,
          actorId: target.id,
          actorName: target.name,
          actorColor: '#E11D48',
          victimName: target.name,
        });
      } else if (attacker && attacker.id === target.id) {
        target.selfKilled = true;
        const selfCause: KillCause = source.kind === 'splash' ? 'self_splash' : 'self_ricochet';
        target.deathCause = selfCause;
        this.addFeed(
          selfCause === 'self_splash'
            ? `${target.name} 高爆溅射误伤了自己！`
            : `${target.name} 反弹炮弹误伤了自己！`,
          '#EF4444',
          {
            kind: 'kill',
            actorId: target.id,
            targetId: target.id,
            cause: selfCause,
            bounces,
          },
        );
        this.considerHighlight({
          kind: 'self_ricochet',
          weight: 90,
          title: selfCause === 'self_splash' ? '高爆乌龙名场面' : '我杀我自己 · 反弹乌龙',
          subtitle: `${target.name} 发射的炮弹${bounces > 0 ? `经 ${bounces} 次反弹` : ''}精准送走自己`,
          timestampSec: Math.round(this.elapsedSec * 10) / 10,
          actorId: target.id,
          actorName: target.name,
          actorColor: target.color,
          victimName: target.name,
          bounces,
          tracePoints: source.tracePoints ? [...source.tracePoints] : undefined,
        });
      } else if (attacker) {
        attacker.killsThisRound++;
        if (bounces >= 2) {
          attacker.multiBounceKillsThisRound++;
        }
        if (bounces >= 3) {
          attacker.tripleRicochetKillsThisRound++;
        }
        if (attacker.alive && (attacker.hp / Math.max(1, attacker.maxHp) <= 0.25 || attacker.bastionTriggered)) {
          attacker.lowHpClutchKillsThisRound++;
        }
        // Check decisive final kill with <= 10% remaining HP while still alive
        if (attacker.alive && attacker.hp / Math.max(1, attacker.maxHp) <= 0.1) {
          const aliveOwnersNow = new Set<string>();
          for (const tk of this.tanks) {
            if (tk.alive) aliveOwnersNow.add(this.ownerKeyOf(tk));
          }
          if (aliveOwnersNow.size <= 1) {
            attacker.decisiveClutch10PctThisRound = true;
          }
        }
        if (this.elapsedSec - attacker.lastFragileBreakAt <= 4.0) {
          attacker.hazardImpactThisRound++;
        }
        if (attacker.bastionTriggered) {
          attacker.badgeMetrics.bastionPostKills++;
        }
        const cause: KillCause =
          source.kind === 'canister'
            ? 'canister'
            : source.kind === 'mine'
              ? 'mine'
              : source.kind === 'turret'
                ? 'turret'
                : source.kind === 'sniper'
                  ? 'sniper'
                  : source.kind === 'splash'
                    ? 'splash'
                    : bounces >= 1
                      ? 'ricochet'
                      : 'direct';
        target.deathCause = cause;
        const killText =
          cause === 'canister'
            ? `${attacker.name} 引爆能量罐炸毁 ${target.name} (+1点)`
            : cause === 'mine'
              ? `${attacker.name} 感应地雷炸毁 ${target.name} (+1点)`
              : cause === 'turret'
                ? `${attacker.name} 哨戒炮击毁 ${target.name} (+1点)`
                : cause === 'sniper'
                  ? `${attacker.name} 狙击光束贯杀 ${target.name} (+1点)`
                  : cause === 'ricochet'
                    ? `${attacker.name} ${bounces}跳折射击毁 ${target.name} (+1点)`
                    : cause === 'splash'
                      ? `${attacker.name} 高爆溅射击毁 ${target.name} (+1点)`
                      : `${attacker.name} 击毁了 ${target.name} (+1点)`;
        this.addFeed(killText, attacker.color, {
          kind: 'kill',
          actorId: attacker.id,
          targetId: target.id,
          cause,
          bounces,
        });

        // 3s Highlight Candidate Selection (strictly highest-weight single moment per round)
        const aliveOwnersNow = new Set<string>();
        for (const tk of this.tanks) {
          if (tk.alive) aliveOwnersNow.add(this.ownerKeyOf(tk));
        }
        const isFinalDecisiveKill = aliveOwnersNow.size <= 1;
        const attackerHpRatio = attacker.alive ? attacker.hp / Math.max(1, attacker.maxHp) : 0;
        const tsSnap = Math.round(this.elapsedSec * 10) / 10;
        if (attacker.alive && attackerHpRatio <= 0.1 && isFinalDecisiveKill) {
          this.considerHighlight({
            kind: 'low_hp_clutch',
            weight: 100,
            title: '残血丝血终极反杀',
            subtitle: `${attacker.name} 仅剩 ${Math.ceil(attacker.hp)} HP 绝境反杀 ${target.name}`,
            timestampSec: tsSnap,
            actorId: attacker.id,
            actorName: attacker.name,
            actorColor: attacker.color,
            victimName: target.name,
            bounces,
            tracePoints: source.tracePoints ? [...source.tracePoints] : undefined,
          });
        } else if (attacker.alive && attacker.bastionTriggered) {
          this.considerHighlight({
            kind: 'bastion_comeback',
            weight: 95,
            title: '不屈锁血极限反杀',
            subtitle: `${attacker.name} 触发不屈壁垒后反杀 ${target.name}`,
            timestampSec: tsSnap,
            actorId: attacker.id,
            actorName: attacker.name,
            actorColor: attacker.color,
            victimName: target.name,
            bounces,
            tracePoints: source.tracePoints ? [...source.tracePoints] : undefined,
          });
        } else if (cause === 'canister') {
          this.considerHighlight({
            kind: 'hazard_reversal',
            weight: 90,
            title: '连锁能量罐绝杀',
            subtitle: `${attacker.name} 引爆连锁能量罐轰飞 ${target.name}`,
            timestampSec: tsSnap,
            actorId: attacker.id,
            actorName: attacker.name,
            actorColor: attacker.color,
            victimName: target.name,
          });
        } else if (bounces >= 3) {
          this.considerHighlight({
            kind: 'triple_ricochet',
            weight: 80,
            title: `${bounces} 跳几何神仙球`,
            subtitle: `${attacker.name} 用 ${bounces} 次折射精准击毁 ${target.name}`,
            timestampSec: tsSnap,
            actorId: attacker.id,
            actorName: attacker.name,
            actorColor: attacker.color,
            victimName: target.name,
            bounces,
            tracePoints: source.tracePoints ? [...source.tracePoints] : undefined,
          });
        } else if (!attacker.alive) {
          this.considerHighlight({
            kind: 'posthumous_kill',
            weight: 75,
            title: '临死遗愿同归反杀',
            subtitle: `${attacker.name} 阵亡后残留攻击带走 ${target.name}`,
            timestampSec: tsSnap,
            actorId: attacker.id,
            actorName: attacker.name,
            actorColor: attacker.color,
            victimName: target.name,
            bounces,
            tracePoints: source.tracePoints ? [...source.tracePoints] : undefined,
          });
        }

        // Leader Bounty Claim: one-time tactical combat surge (NO permanent snowball points)
        if (
          this.bountyTargetId &&
          !this.bountyClaimed &&
          target.id === this.bountyTargetId &&
          attacker.alive &&
          !this.areAllies(attacker, target)
        ) {
          this.bountyClaimed = true;
          attacker.ammo = attacker.maxAmmo;
          attacker.reloadTimer = 0;
          attacker.tempShield = Math.max(attacker.tempShield, BOUNTY_CONSTANTS.REWARD_SHIELD);
          attacker.tempShieldTimer = Math.max(
            attacker.tempShieldTimer,
            BOUNTY_CONSTANTS.REWARD_SHIELD_SEC,
          );
          const healRes = this.healTank(
            attacker,
            attacker.maxHp * BOUNTY_CONSTANTS.REWARD_HEAL_RATIO,
            false,
          );
          this.emitVfx('bounty_claim', attacker.x, attacker.y, {
            radius: 46,
            color: '#F59E0B',
            text: `终结悬赏 · 满弹+30盾+${Math.round(healRes.hpGained)}HP!`,
            actorId: attacker.id,
          });
          this.addFeed(
            `🎯 ${attacker.name} 终结悬赏领跑者 ${target.name}！获得满弹 + 30 临时盾 + 25% 回血`,
            '#F59E0B',
            { kind: 'bounty', actorId: attacker.id, targetId: target.id },
          );
        }

        // Sustain 3: blood_harvest (+20% max HP on enemy kill; report actual HP & shield gain)
        if (attacker.alive && attacker.stats.badges.has('blood_harvest')) {
          const harvestAmt = attacker.maxHp * 0.2;
          const healed = this.healTank(attacker, harvestAmt, true);
          attacker.badgeMetrics.bloodHarvestHealed += healed.hpGained + healed.shieldGained;
          const hpInt = Math.round(healed.hpGained);
          const shInt = Math.round(healed.shieldGained);
          if (hpInt > 0 || shInt > 0) {
            const label =
              hpInt > 0 && shInt > 0
                ? `+${hpInt} HP · +${shInt} 盾`
                : hpInt > 0
                  ? `+${hpInt} HP`
                  : `+${shInt} 过量盾`;
            this.emitVfx('lifesteal', attacker.x, attacker.y, {
              color: hpInt > 0 ? '#16A34A' : '#10B981',
              text: label,
              actorId: attacker.id,
              targetId: attacker.id,
              subKind: hpInt > 0 ? 'hp_heal' : 'shield_gain',
            });
          }
        }

        // Fire Rate 9: frenzy_reaper (refill mag immediately + arm 4s double fire-rate for next shot while alive!)
        if (attacker.alive && attacker.stats.badges.has('frenzy_reaper')) {
          attacker.ammo = attacker.maxAmmo;
          attacker.reloadTimer = 0;
          attacker.frenzyPendingTimer = 4.0;
          this.emitVfx('dash', attacker.x, attacker.y, {
            color: '#EC4899',
            text: '狂热就绪!',
            actorId: attacker.id,
          });
        }
      }

      // Snapshot verifiable Death Recap (last 5s damage breakdown + killer trace) strictly for victim's private view
      const cutoff = this.elapsedSec - 5.0;
      const dmgMap = new Map<string, SelfDeathDamageEntry>();
      for (const entry of target.damageLog) {
        if (entry.time < cutoff) continue;
        const key = `${entry.sourceId}:${entry.cause}`;
        const existing = dmgMap.get(key);
        if (existing) {
          existing.amount += entry.amount;
        } else {
          dmgMap.set(key, {
            sourceId: entry.sourceId,
            sourceName: entry.sourceName,
            color: entry.color,
            amount: entry.amount,
            cause: entry.cause,
          });
        }
      }
      const last5sDamage = Array.from(dmgMap.values())
        .map((e) => ({ ...e, amount: Math.round(e.amount) }))
        .filter((e) => e.amount > 0)
        .sort((a, b) => b.amount - a.amount);

      const finalCause: KillCause =
        target.deathCause ?? (isPoison ? 'poison' : isHazard ? 'hazard' : 'direct');
      const finalTracePts =
        source.tracePoints && source.tracePoints.length >= 2
          ? [...source.tracePoints]
          : undefined;
      target.deathRecap = {
        eliminatedAtSec: Math.round(this.elapsedSec * 10) / 10,
        killerId: isPoison || isHazard ? null : (attacker?.id ?? null),
        killerName: isPoison
          ? '迷宫毒圈'
          : isHazard
            ? '过载地板'
            : attacker?.id === target.id
              ? `${target.name}（自伤）`
              : (attacker?.name ?? '未知'),
        killerColor: isPoison ? '#16A34A' : isHazard ? '#EA580C' : (attacker?.color ?? target.color),
        cause: finalCause,
        bounces,
        last5sTotal: Math.round(Array.from(dmgMap.values()).reduce((sum, e) => sum + e.amount, 0)),
        last5sDamage,
        tracePoints: finalTracePts,
      };

      // Highlight ricochet / sniper / decisive kill trajectory polyline on battlefield
      if (finalTracePts && (bounces >= 1 || finalCause === 'sniper' || isSelfKillNow)) {
        this.lastKillTrace = {
          points: finalTracePts,
          bounces,
          killerName: isSelfKillNow ? `${target.name}(乌龙)` : (attacker?.name ?? ''),
          victimId: target.id,
          cause: finalCause,
          color: isSelfKillNow ? '#EF4444' : (attacker?.color ?? '#F59E0B'),
        };
        this.lastKillTraceAt = this.elapsedSec;
      }

      // Check if this owner (player or whole team) is now fully eliminated
      const ownerKey = this.ownerKeyOf(target);
      if (!this.eliminatedOwners.has(ownerKey)) {
        const ownerStillAlive = this.tanks.some(
          (t) => t.alive && this.ownerKeyOf(t) === ownerKey,
        );
        if (!ownerStillAlive) {
          this.eliminatedOwners.add(ownerKey);
          this.eliminationOrder.push(ownerKey);
        }
      }
    }
  }

  private updateCheckpoints(dt: number): void {
    for (let i = this.checkpoints.length - 1; i >= 0; i--) {
      const cp = this.checkpoints[i];
      const insideTanks = this.tanks.filter(
        (t) => t.alive && dist(t.x, t.y, cp.x, cp.y) <= cp.radius + 4,
      );

      const distinctOwners = new Map<string, TankEntity[]>();
      for (const t of insideTanks) {
        const key = this.ownerKeyOf(t);
        const list = distinctOwners.get(key) ?? [];
        list.push(t);
        distinctOwners.set(key, list);
      }

      if (distinctOwners.size > 1) {
        // Contested: pause capture progress
        cp.contested = true;
        cp.teamBoosted = false;
      } else if (distinctOwners.size === 1) {
        cp.contested = false;
        const [ownerKey, tanksIn] = Array.from(distinctOwners.entries())[0];
        const fastestTank = tanksIn.reduce((a, b) =>
          b.stats.captureSpeedMult > a.stats.captureSpeedMult ? b : a,
        );

        if (cp.capturingOwner !== ownerKey) {
          cp.capturingOwner = ownerKey;
          cp.capturingTankId = fastestTank.id;
          cp.capturingColor = fastestTank.color;
          cp.progress = 0;
        }
        cp.capturingTankId = fastestTank.id;
        cp.graceTimer = fastestTank.stats.badges.has('fast_hack') ? 2.0 : 0;

        // Extra teammate in same circle speeds capture (+25%)
        const isCoop = tanksIn.length > 1;
        cp.teamBoosted = isCoop;
        const teamBonus = isCoop ? 1.25 : 1.0;
        const capSpeed =
          (fastestTank.stats.captureSpeedMult * teamBonus) / GAME_CONSTANTS.BASE_CAPTURE_TIME;
        cp.progress = Math.min(1, cp.progress + capSpeed * dt);
        for (const tIn of tanksIn) {
          tIn.zoneControlSecThisRound += dt;
        }
        this.lastCombatOrCapSec = this.elapsedSec;

        if (cp.progress >= 1) {
          this.lastCombatOrCapSec = this.elapsedSec;
          // Capture completed! Check if ANY teammate inside the circle has prophet_bounty
          const hasProphetBonus = tanksIn.some((t) => t.stats.badges.has('prophet_bounty'));
          const bonusPt = hasProphetBonus ? 1 : 0;
          const totalPts = cp.points + bonusPt;
          fastestTank.capturesThisRound++;
          fastestTank.capturePointsThisRound += totalPts;
          if (isCoop) {
            for (const mate of tanksIn) {
              if (mate.id !== fastestTank.id) {
                mate.teamAssistCaptures++;
              }
            }
          }

          // Tactical Module: capture_siphon (first checkpoint capture heals +20 HP)
          if (
            fastestTank.tacticalModule === 'capture_siphon' &&
            !fastestTank.tacticalModuleConsumed
          ) {
            fastestTank.tacticalModuleConsumed = true;
            const { hpGained } = this.healTank(fastestTank, 20, false);
            if (hpGained > 0.5) {
              this.emitVfx('lifesteal', fastestTank.x, fastestTank.y, {
                color: '#0D9488',
                text: `意外收获 +${Math.round(hpGained)}`,
                actorId: fastestTank.id,
                subKind: 'hp_heal',
              });
            }
          }

          // Guaranteed final duel: golden objective grants immediate combat buff (ammo refill + 35 temporary shield)
          const isFinalDuelGolden = this.isGuaranteedFinalDuel && cp.kind === 'golden';
          if (isFinalDuelGolden) {
            fastestTank.ammo = fastestTank.maxAmmo;
            fastestTank.reloadTimer = 0;
            fastestTank.overhealShield = Math.min(55, fastestTank.overhealShield + 35);
          }

          this.emitVfx('capture_done', cp.x, cp.y, {
            color: fastestTank.color,
            radius: cp.radius + 14,
            text: isFinalDuelGolden
              ? '决战增益! 满弹+35盾'
              : isCoop
                ? `协同 +${totalPts}点`
                : `+${totalPts}点`,
            actorId: fastestTank.id,
            subKind: cp.kind === 'golden' ? 'golden_capture' : undefined,
          });
          this.addFeed(
            isCoop
              ? `${fastestTank.name} 与队友协同占领${cp.kind === 'golden' ? '黄金' : ''}打卡点 (+${totalPts}点)`
              : `${fastestTank.name} 占领${cp.kind === 'golden' ? '黄金' : ''}打卡点 (+${totalPts}点)`,
            cp.kind === 'golden' ? '#D97706' : fastestTank.color,
            {
              kind: 'capture',
              actorId: fastestTank.id,
              isTeamAssist: isCoop,
            },
          );
          this.checkpoints.splice(i, 1);
        }
      } else {
        cp.contested = false;
        cp.teamBoosted = false;
        // Nobody inside: check Tactics 3 fast_hack 2s grace timer
        if (cp.graceTimer > 0) {
          cp.graceTimer = Math.max(0, cp.graceTimer - dt);
        } else if (cp.progress > 0) {
          cp.progress = Math.max(0, cp.progress - dt * 0.7);
          if (cp.progress === 0) {
            cp.capturingOwner = null;
            cp.capturingTankId = null;
            cp.capturingColor = null;
          }
        }
      }
    }
  }

  private updateTacticalPickups(dt: number): void {
    const refs: PickupParticipantRef[] = this.tanks.map((t) => ({
      id: t.id,
      teamId: t.teamId,
      color: t.color,
      x: t.x,
      y: t.y,
      alive: t.alive,
      speed: t.stats.moveSpeed,
      captureSpeedMult: t.stats.captureSpeedMult,
      economyRankRatio: t.economyRankRatio,
      hasPickupRadarModule: t.tacticalModule === 'pickup_radar',
    }));
    const occupied: Vec2[] = [
      ...this.checkpoints.map((c) => ({ x: c.x, y: c.y })),
      ...this.chests.map((c) => ({ x: c.x, y: c.y })),
      ...this.scheduledSpawns.map((s) => ({ x: s.x, y: s.y })),
    ];
    // Predict poison safe radius 8s ahead
    const futureShrink = this.poisonActive ? 8 * 14 : 0;
    const outcome = this.tacticalPickups.step(dt, this.elapsedSec, refs, occupied, {
      active: this.poisonActive,
      centerX: this.poisonCenterX,
      centerY: this.poisonCenterY,
      futureSafeRadius: Math.max(70, this.poisonCurrentRadius - futureShrink - 24),
    });

    if (outcome.justWarned) {
      const meta = TACTICAL_PICKUP_META[outcome.justWarned.kind];
      this.addFeed(`战术补给「${meta.name}」将在 2.5s 后空投！`, meta.color, {
        kind: 'pickup',
      });
    }

    if (outcome.collected) {
      const collector = this.tankById.get(outcome.collected.collectorId);
      const meta = TACTICAL_PICKUP_META[outcome.collected.kind];
      this.lastCombatOrCapSec = this.elapsedSec;
      this.tacticalPickupCollectorId = outcome.collected.collectorId;
      this.tacticalPickupKind = outcome.collected.kind;

      if (collector && collector.alive) {
        if (outcome.collected.kind === 'overload_shield') {
          collector.tempShield = Math.max(
            collector.tempShield,
            TACTICAL_PICKUP_CONSTANTS.OVERLOAD_SHIELD_AMOUNT,
          );
          collector.tempShieldTimer = TACTICAL_PICKUP_CONSTANTS.OVERLOAD_SHIELD_SEC;
        } else if (outcome.collected.kind === 'emergency_resupply') {
          collector.ammo = collector.maxAmmo;
          collector.reloadTimer = 0;
          collector.resupplyBuffTimer = TACTICAL_PICKUP_CONSTANTS.RESUPPLY_BUFF_SEC;
        } else if (outcome.collected.kind === 'pulse_core') {
          collector.pulseCoreTimer = TACTICAL_PICKUP_CONSTANTS.PULSE_CORE_SEC;
        }
        if (collector.tacticalModule === 'pickup_radar') {
          collector.tacticalModuleConsumed = true;
        } else if (
          collector.tacticalModule === 'capture_siphon' &&
          !collector.tacticalModuleConsumed
        ) {
          collector.tacticalModuleConsumed = true;
          this.healTank(collector, 20, false);
        }

        this.emitVfx('pickup_collect', outcome.collected.x, outcome.collected.y, {
          color: meta.color,
          radius: 34,
          text: `${meta.name} (${meta.shortTag})`,
          actorId: collector.id,
        });
        this.addFeed(`${collector.name} 夺取了战术补给「${meta.name}」！`, meta.color, {
          kind: 'pickup',
          actorId: collector.id,
        });
      }
    }
  }

  getPickupRadarHintFor(playerId: string): TacticalPickupWarningSnap | undefined {
    const t = this.tankById.get(playerId);
    if (!t || !t.alive || t.tacticalModule !== 'pickup_radar') return undefined;
    return this.tacticalPickups.getRadarWarning(this.elapsedSec);
  }

  getActiveModuleStatusFor(
    playerId: string,
  ): { moduleId: TacticalModuleId | null; consumed: boolean } | undefined {
    const t = this.tankById.get(playerId);
    if (!t || !t.tacticalModule) return undefined;
    return { moduleId: t.tacticalModule, consumed: t.tacticalModuleConsumed };
  }

  private updateChests(): void {
    for (let i = this.chests.length - 1; i >= 0; i--) {
      const ch = this.chests[i];
      const opener = this.tanks.find(
        (t) => t.alive && dist(t.x, t.y, ch.x, ch.y) <= ch.radius + GAME_CONSTANTS.TANK_RADIUS,
      );
      if (opener) {
        opener.chestsThisRound++;
        this.emitVfx('chest_open', ch.x, ch.y, {
          color: '#9333EA',
          radius: 34,
          text: '洗点券 +1!',
        });
        this.addFeed(`${opener.name} 开启了洗点宝箱！获得洗点券`, '#9333EA', {
          kind: 'chest',
          actorId: opener.id,
        });
        this.chests.splice(i, 1);
      }
    }
  }

  private updateOverloadZones(dt: number): void {
    if (this.overloadZones.length === 0) return;

    this.pathfinder.clearHazardCosts();

    for (const zone of this.overloadZones) {
      let occupied = false;
      let occupierId: string | null = null;
      for (const tank of this.tanks) {
        if (!tank.alive) continue;
        if (dist(tank.x, tank.y, zone.x, zone.y) <= zone.radius) {
          occupied = true;
          occupierId = tank.id;
          break;
        }
      }

      if (zone.phase === 'idle') {
        if (occupied) {
          zone.phase = 'charging';
          zone.dwellSec = dt;
          zone.lastTriggererId = occupierId;
        }
      } else if (zone.phase === 'charging') {
        if (occupied) {
          zone.dwellSec += dt;
          if (occupierId) zone.lastTriggererId = occupierId;
          if (zone.dwellSec >= OVERLOAD_ZONE_CONSTANTS.DWELL_SEC) {
            zone.dwellSec = OVERLOAD_ZONE_CONSTANTS.DWELL_SEC;
            zone.phase = 'warning';
            zone.timerSec = OVERLOAD_ZONE_CONSTANTS.WARNING_SEC;
          }
        } else {
          zone.dwellSec = Math.max(0, zone.dwellSec - dt * OVERLOAD_ZONE_CONSTANTS.DECAY_RATE);
          if (zone.dwellSec <= 0) {
            zone.phase = 'idle';
            zone.lastTriggererId = null;
          }
        }
      } else if (zone.phase === 'warning') {
        // Irreversible once triggered: finishes blast even if trigger tank leaves
        zone.timerSec -= dt;
        if (zone.timerSec <= 0) {
          this.lastCombatOrCapSec = this.elapsedSec;
          this.emitVfx('overload_blast', zone.x, zone.y, {
            radius: zone.radius + 10,
            color: '#EA580C',
            text: `过载 -${OVERLOAD_ZONE_CONSTANTS.DAMAGE}`,
          });
          const triggerer = zone.lastTriggererId ? this.tankById.get(zone.lastTriggererId) : undefined;
          for (const tank of this.tanks) {
            if (!tank.alive) continue;
            if (dist(tank.x, tank.y, zone.x, zone.y) <= zone.radius + tank.effectiveRadius * 0.45) {
              if (triggerer && triggerer.id !== tank.id && !this.areAllies(triggerer, tank)) {
                triggerer.hazardImpactThisRound++;
              }
              let hazardDmg: number = OVERLOAD_ZONE_CONSTANTS.DAMAGE;
              if (tank.tacticalModule === 'overload_insulation' && !tank.tacticalModuleConsumed) {
                tank.tacticalModuleConsumed = true;
                hazardDmg = Math.round(OVERLOAD_ZONE_CONSTANTS.DAMAGE * 0.45);
                this.emitVfx('shield_block', tank.x, tank.y, {
                  color: '#EA580C',
                  text: '过载绝缘!',
                  actorId: tank.id,
                });
              }
              this.applyDamage(tank, hazardDmg, null, { kind: 'hazard' });
            }
          }
          zone.phase = 'cooldown';
          zone.timerSec = OVERLOAD_ZONE_CONSTANTS.COOLDOWN_SEC;
          zone.dwellSec = 0;
        }
      } else if (zone.phase === 'cooldown') {
        zone.timerSec -= dt;
        if (zone.timerSec <= 0) {
          zone.phase = 'idle';
          zone.timerSec = 0;
        }
      }

      // Update unified pathfinder hazard cost map for AI routing
      if (zone.phase === 'warning') {
        this.pathfinder.addCellHazardCost(zone.row, zone.col, 6.0);
      } else if (
        zone.phase === 'charging' &&
        zone.dwellSec >= OVERLOAD_ZONE_CONSTANTS.DWELL_SEC * 0.45
      ) {
        this.pathfinder.addCellHazardCost(zone.row, zone.col, 2.5);
      }
    }
  }

  private updateEnergyCanisters(dt: number): void {
    if (!this.arenaEvents.hasCanisters) return;
    // Clear hazard costs if this map doesn't also run overload zones
    if (this.overloadZones.length === 0) {
      this.pathfinder.clearHazardCosts();
    }

    const { blasts, chainPrimes } = this.arenaEvents.stepCanisters(dt);
    for (const cp of chainPrimes) {
      this.emitVfx('canister_prime', cp.x, cp.y, {
        radius: ENERGY_CANISTER_CONSTANTS.BLAST_RADIUS,
        color: '#F43F5E',
        text: `连锁×${cp.chainDepth + 1}!`,
        actorId: cp.triggererId ?? undefined,
      });
    }

    for (const blast of blasts) {
      this.lastCombatOrCapSec = this.elapsedSec;
      this.emitVfx('canister_blast', blast.x, blast.y, {
        radius: blast.radius,
        color: '#E11D48',
        text: blast.chainDepth > 0 ? `连锁爆破×${blast.chainDepth + 1}` : '能量罐爆破!',
        actorId: blast.triggererId ?? undefined,
      });
      const triggerer = blast.triggererId ? this.tankById.get(blast.triggererId) : null;

      for (const tank of this.tanks) {
        if (!tank.alive) continue;
        const d = dist(tank.x, tank.y, blast.x, blast.y);
        if (d > blast.radius + tank.effectiveRadius * 0.45) continue;
        if (
          !hasLineOfSight(
            blast.x,
            blast.y,
            tank.x,
            tank.y,
            this.maze.walls,
            this.destroyedWalls,
            WALL_HALF,
          )
        ) {
          continue;
        }
        const hitKey = `${blast.chainId}:${tank.id}`;
        const prevHits = this.canisterChainHits.get(hitKey) ?? 0;
        this.canisterChainHits.set(hitKey, prevHits + 1);
        const decayMult =
          prevHits > 0 ? Math.pow(ENERGY_CANISTER_CONSTANTS.REPEAT_HIT_MULT, prevHits) : 1.0;
        const dmg = Math.round(blast.damage * decayMult);

        const isTeamAccident = Boolean(
          this.mode === 'team' && triggerer && triggerer.id !== tank.id && this.areAllies(triggerer, tank),
        );
        if (triggerer && triggerer.id !== tank.id && !isTeamAccident) {
          triggerer.hazardImpactThisRound++;
        }
        this.applyDamage(tank, dmg, isTeamAccident ? null : (triggerer?.id ?? null), {
          kind: 'canister',
          isTeamAccident,
          accidentTriggerName: triggerer?.name,
        });
      }
    }

    // Feed remaining primed canisters into unified pathfinder hazard cost map
    for (const pc of this.arenaEvents.getPrimedCanisters()) {
      this.pathfinder.addCellHazardCost(pc.row, pc.col, 6.5);
    }
  }

  private updatePoison(dt: number): void {
    if (!this.poisonActive) return;
    for (const tank of this.tanks) {
      if (!tank.alive) continue;
      const d = dist(tank.x, tank.y, this.poisonCenterX, this.poisonCenterY);
      if (d > this.poisonCurrentRadius) {
        this.applyDamage(tank, this.poisonDps * dt, null, { kind: 'poison' });
      }
    }
  }

  private checkBattleEnd(): void {
    const aliveOwners = new Set<string>();
    for (const t of this.tanks) {
      if (t.alive) aliveOwners.add(this.ownerKeyOf(t));
    }

    const timedOut = this.elapsedSec >= GAME_CONSTANTS.MAX_BATTLE_SEC;
    if (aliveOwners.size <= 1 || timedOut) {
      this.finished = true;

      // Determine winner among remaining alive owners (if timed out, highest total HP wins)
      let winnerOwnerKey: string;
      if (aliveOwners.size === 1) {
        winnerOwnerKey = Array.from(aliveOwners)[0];
      } else if (aliveOwners.size > 1) {
        const ownerHp = Array.from(aliveOwners).map((key) => {
          const hpSum = this.tanks
            .filter((t) => t.alive && this.ownerKeyOf(t) === key)
            .reduce((s, t) => s + t.hp, 0);
          return { key, hpSum };
        });
        ownerHp.sort((a, b) => a.hpSum - b.hpSum); // lowest eliminated earlier
        winnerOwnerKey = ownerHp[ownerHp.length - 1].key;
        for (let i = 0; i < ownerHp.length - 1; i++) {
          this.eliminationOrder.push(ownerHp[i].key);
        }
      } else {
        // Simultaneous mutual KO: last person in eliminationOrder wins!
        winnerOwnerKey =
          this.eliminationOrder[this.eliminationOrder.length - 1] ??
          this.ownerKeyOf(this.tanks[0]);
        this.eliminationOrder.pop();
      }

      const perPlayerStats: BattleResult['perPlayerStats'] = {};
      for (const t of this.tanks) {
        const roundedCause: Partial<Record<KillCause, number>> = {};
        for (const [k, v] of Object.entries(t.damageTakenByCause)) {
          if (typeof v === 'number' && v >= 0.5) {
            roundedCause[k as KillCause] = Math.round(v);
          }
        }
        perPlayerStats[t.id] = {
          kills: t.killsThisRound,
          assists: t.assistsThisRound,
          captures: t.capturesThisRound,
          capturePoints: t.capturePointsThisRound,
          chests: t.chestsThisRound,
          damageDealt: Math.round(t.damageDealt),
          damageTakenHp: Math.round(t.damageTakenHp),
          damageBlockedShield: Math.round(t.damageBlockedShield),
          damageTakenByCause: roundedCause,
          wallsBroken: t.wallsBroken,
          teamAssistCaptures: t.teamAssistCaptures,
          multiBounceKills: t.multiBounceKillsThisRound,
          tripleRicochetKills: t.tripleRicochetKillsThisRound,
          lowHpClutchKills: t.lowHpClutchKillsThisRound,
          decisiveClutch10Pct: t.decisiveClutch10PctThisRound,
          zoneControlSec: Math.round(t.zoneControlSecThisRound * 10) / 10,
          hazardImpact: t.hazardImpactThisRound,
          selfKilled: t.selfKilled,
          deathCause: t.deathCause,
          bastionTriggered: t.bastionTriggered,
          aliveAtEnd: t.alive,
          hpRemaining: Math.ceil(t.hp),
        };
      }

      const perPlayerAttributions: Record<string, SelfRoundAttribution> = {};
      for (const t of this.tanks) {
        perPlayerAttributions[t.id] = this.buildAttributionFor(t);
      }
      const publicClues: ObservedPublicClue[] = [];
      for (const [targetId, tags] of this.publicClueMap.entries()) {
        for (const tag of tags) {
          publicClues.push({ round: this.round, targetId, tag });
        }
      }

      this.result = {
        durationSec: Math.round(this.elapsedSec * 10) / 10,
        winnerOwnerKey,
        eliminationOrder: [...this.eliminationOrder],
        perPlayerStats,
        perPlayerAttributions,
        publicClues,
        tacticalPickupCollectorId: this.tacticalPickupCollectorId,
        tacticalPickupKind: this.tacticalPickupKind,
        highlight: this.bestHighlight ?? undefined,
      };
    }
  }

  buildSnapshot(forPlayerId?: string, tickRate = 30): BattleSnapshot {
    // S1 Strict Fog-of-War Privacy:
    // Public TankSnap NEVER exposes exact enemy maxHp (Armor level) or maxAmmo (FireRate tier).
    // All tanks in public snapshots use normalized 0..100 percentages (maxHp=100, maxAmmo=100);
    // each player's own exact HP/maxHp/ammo/maxAmmo is sent privately via `battle:private` (`selfVitals`).
    const tanks: TankSnap[] = this.tanks.map((t) => {
      const hpPct = t.alive
        ? Math.max(1, Math.min(100, Math.round((t.hp / Math.max(1, t.maxHp)) * 100)))
        : 0;
      const ammoPct = Math.max(0, Math.min(100, Math.round((t.ammo / Math.max(1, t.maxAmmo)) * 100)));
      return {
        id: t.id,
        name: t.name,
        color: t.color,
        x: Math.round(t.x * 10) / 10,
        y: Math.round(t.y * 10) / 10,
        angle: Math.round(t.angle * 1000) / 1000,
        turretAngle: Math.round(t.turretAngle * 1000) / 1000,
        hp: hpPct,
        maxHp: 100,
        alive: t.alive,
        ammo: ammoPct,
        maxAmmo: 100,
        cloaked: t.cloaked,
        invulnerable: t.invulnTimer > 0,
        dashActive: t.dashTimer > 0,
        frenzyActive: t.frenzyTimer > 0,
        frenzyPending: t.frenzyPendingTimer > 0 && t.frenzyTimer <= 0 ? true : undefined,
        regenActive:
          t.stats.badges.has('regen_shield') &&
          this.elapsedSec - t.lastDamageTime >= 4.0 &&
          t.hp < t.maxHp,
        overhealShield:
          t.overhealShield + t.tempShield > 0.5
            ? Math.round(t.overhealShield + t.tempShield)
            : undefined,
        slowed: t.slowTimer > 0,
        silenced: t.silenceTimer > 0,
        empFieldActive: t.alive && t.stats.badges.has('emp_field'),
        orbitShieldAngle: t.alive && t.orbitShieldReady ? Math.round(t.orbitShieldAngle * 100) / 100 : null,
        radius: t.effectiveRadius,
        killsThisRound: t.killsThisRound,
        capturesThisRound: t.capturesThisRound,
        lastHitAge: Math.round(Math.max(0, this.elapsedSec - t.lastHitTime) * 100) / 100,
        lastFireAge: Math.round(Math.max(0, this.elapsedSec - t.lastFireTime) * 100) / 100,
        ...(t.teleportedThisTick ? { teleported: true } : {}),
        ...(this.arenaEvents.isBoosted(t.id) ? { boosted: true } : {}),
        ...(t.pulseCoreTimer > 0 ? { pulseCoreArmed: true } : {}),
        ...(t.resupplyBuffTimer > 0 ? { resupplyBuffActive: true } : {}),
        ...(t.alive && t.commanderOrderTimer > 0 ? { activeOrder: t.commanderOrderId } : {}),
      };
    });

    const bullets: BulletSnap[] = this.bullets.map((b) => ({
      id: b.id,
      x: Math.round(b.x * 10) / 10,
      y: Math.round(b.y * 10) / 10,
      radius: b.radius,
      bounces: b.bounces,
      isWallBreaker: b.isWallBreaker,
      isHoming: b.isHoming && b.bounces >= 1,
      actuallyCurved: b.actuallyCurved || undefined,
      isExplosive: b.isExplosive,
      isSniperBeam: b.isSniperBeam || undefined,
      isCrit: b.isCrit || undefined,
      isTurretShot: b.isTurretShot || undefined,
      color: b.color,
    }));

    const checkpoints: CheckpointSnap[] = this.checkpoints.map((cp) => ({
      id: cp.id,
      x: cp.x,
      y: cp.y,
      radius: cp.radius,
      kind: cp.kind,
      points: cp.points,
      progress: Math.round(cp.progress * 100) / 100,
      capturingColor: cp.capturingColor,
      contested: cp.contested,
      teamBoosted: cp.teamBoosted,
    }));

    const chests: ChestSnap[] = this.chests.map((c) => ({
      id: c.id,
      x: c.x,
      y: c.y,
      radius: c.radius,
    }));

    const mines: MineSnap[] | undefined =
      this.mines.length > 0
        ? this.mines.map((m) => ({
            id: m.id,
            ownerId: m.ownerId,
            x: Math.round(m.x * 10) / 10,
            y: Math.round(m.y * 10) / 10,
            radius: m.radius,
            color: m.color,
            armed: m.armTimer <= 0,
          }))
        : undefined;

    const turrets: TurretSnap[] | undefined =
      this.turrets.length > 0
        ? this.turrets.map((tr) => ({
            id: tr.id,
            ownerId: tr.ownerId,
            x: Math.round(tr.x * 10) / 10,
            y: Math.round(tr.y * 10) / 10,
            turretAngle: Math.round(tr.turretAngle * 100) / 100,
            hp: Math.max(0, Math.min(100, Math.round((tr.hp / Math.max(1, tr.maxHp)) * 100))),
            maxHp: 100,
            color: tr.color,
            lifeRatio: Math.round(clamp(tr.lifeRemaining / Math.max(1, tr.maxLife), 0, 1) * 100) / 100,
          }))
        : undefined;

    const upcomingGolden = this.scheduledSpawns.find(
      (s) => s.kind === 'golden' && s.spawnAt > this.elapsedSec && s.spawnAt - this.elapsedSec <= 3.0,
    );
    const goldenWarning: GoldenWarningSnap | undefined = upcomingGolden
      ? {
          x: upcomingGolden.x,
          y: upcomingGolden.y,
          inSec: Math.round((upcomingGolden.spawnAt - this.elapsedSec) * 10) / 10,
        }
      : undefined;

    const warningSec = this.poisonActive
      ? 0
      : Math.max(0, Math.ceil(this.effectivePoisonStartSec - this.elapsedSec));

    const prophetHints = forPlayerId ? this.getProphetHints(forPlayerId) : undefined;
    const selfDeathRecap = forPlayerId ? this.getDeathRecapFor(forPlayerId) : undefined;
    const selfIntentHint = forPlayerId ? this.getIntentHintFor(forPlayerId) : undefined;
    const activeKillTrace =
      this.lastKillTrace && (this.finished || this.elapsedSec - this.lastKillTraceAt <= 2.2)
        ? this.lastKillTrace
        : undefined;

    const overloadZonesSnap: OverloadZoneSnap[] | undefined =
      this.overloadZones.length > 0
        ? this.overloadZones.map((z) => ({
            id: z.id,
            phase: z.phase,
            progress:
              z.phase === 'charging'
                ? Math.round(clamp(z.dwellSec / OVERLOAD_ZONE_CONSTANTS.DWELL_SEC, 0, 1) * 100) / 100
                : z.phase === 'warning'
                  ? Math.round(
                      clamp(1 - z.timerSec / OVERLOAD_ZONE_CONSTANTS.WARNING_SEC, 0, 1) * 100,
                    ) / 100
                  : z.phase === 'cooldown'
                    ? Math.round(
                        clamp(1 - z.timerSec / OVERLOAD_ZONE_CONSTANTS.COOLDOWN_SEC, 0, 1) * 100,
                      ) / 100
                    : 0,
          }))
        : undefined;

    const fragileWallHits = this.arenaEvents.getFragileWallHitsSnap();
    const canisters = this.arenaEvents.getCanistersSnap();
    const activeBountyTargetId =
      this.bountyTargetId && !this.bountyClaimed ? this.bountyTargetId : undefined;

    const tacticalPickup = this.tacticalPickups.getSnapshot();
    const tacticalPickupWarning = this.tacticalPickups.getPublicWarning(this.elapsedSec);

    return {
      seq: this.tickSeq,
      tickRate,
      round: this.round,
      elapsedSec: Math.round(this.elapsedSec * 10) / 10,
      mazeId: this.maze.id,
      mazeName: this.maze.name,
      mazeTerrainLabel: this.maze.terrainLabel,
      arenaRuleId: this.arenaRuleId,
      overloadZones: overloadZonesSnap,
      ...(fragileWallHits ? { fragileWallHits } : {}),
      ...(canisters ? { canisters } : {}),
      ...(activeBountyTargetId ? { bountyTargetId: activeBountyTargetId } : {}),
      scheduleTier: this.schedule.tier,
      width: this.maze.width,
      height: this.maze.height,
      destroyedWallIds: Array.from(this.destroyedWalls),
      tanks,
      bullets,
      checkpoints,
      chests,
      mines,
      turrets,
      goldenWarning,
      ...(tacticalPickup ? { tacticalPickup } : {}),
      ...(tacticalPickupWarning ? { tacticalPickupWarning } : {}),
      wrecks: this.wrecks,
      poison: {
        active: this.poisonActive,
        warningSec,
        centerX: this.poisonCenterX,
        centerY: this.poisonCenterY,
        currentRadius: Math.round(this.poisonCurrentRadius),
        dps: this.poisonDps,
      },
      vfx: this.pendingVfx,
      bulletEvents: this.pendingBulletEvents.length > 0 ? this.pendingBulletEvents : undefined,
      finalKillTrace: activeKillTrace,
      killFeed: this.killFeed,
      prophetHints,
      selfDeathRecap,
      selfIntentHint,
    };
  }

  private recordPublicClue(tankId: string, tag: string): void {
    let set = this.publicClueMap.get(tankId);
    if (!set) {
      set = new Set<string>();
      this.publicClueMap.set(tankId, set);
    }
    if (set.size < 4) set.add(tag);
  }

  getDeathRecapFor(forPlayerId: string): SelfDeathRecap | undefined {
    const t = this.tankById.get(forPlayerId);
    if (!t || t.alive) return undefined;
    return t.deathRecap;
  }

  getIntentHintFor(forPlayerId: string): string | undefined {
    const t = this.tankById.get(forPlayerId);
    if (!t || !t.alive) return undefined;
    return t.intentHint;
  }

  getSelfVitalsFor(
    forPlayerId: string,
  ): { hp: number; maxHp: number; ammo: number; maxAmmo: number; shield: number } | undefined {
    const t = this.tankById.get(forPlayerId);
    if (!t) return undefined;
    return {
      hp: Math.ceil(t.hp),
      maxHp: t.maxHp,
      ammo: t.ammo,
      maxAmmo: t.maxAmmo,
      shield: Math.round(t.overhealShield + t.tempShield),
    };
  }

  private buildAttributionFor(t: TankEntity): SelfRoundAttribution {
    const m = t.badgeMetrics;
    const impacts: SelfBadgeImpact[] = [];
    const push = (badgeId: BadgeId, triggers: number, summary: string) => {
      if (triggers > 0) impacts.push({ badgeId, triggers, summary });
    };

    if (t.bastionTriggered && m.bastionAt !== null) {
      const endT = t.eliminatedAt ?? this.elapsedSec;
      const extraSec = Math.max(0, endT - m.bastionAt);
      const parts = [`清弹 ${m.bastionBulletsCleared} 发`, `多活 ${extraSec.toFixed(1)}s`];
      if (m.bastionPostKills > 0) parts.push(`锁血后反杀 ${m.bastionPostKills} 人`);
      push('unyielding_bastion', 1, parts.join(' · '));
    }
    if (m.magneticCurves > 0) {
      push('magnetic_curve', m.magneticCurves, `实际拐弯 ${m.magneticCurves} 次 · 命中 ${m.magneticHits} 发`);
    }
    if (m.sniperHits > 0 || m.sniperPierces > 0) {
      push('piercing_sniper', Math.max(1, m.sniperHits), `命中 ${m.sniperHits} 发 · 穿透 ${m.sniperPierces} 次`);
    }
    if (m.empSilenced > 0 || m.empBulletsCleared > 0) {
      push('overload_pulse', m.empSilenced + m.empBulletsCleared, `沉默 ${m.empSilenced} 人次 · 清弹 ${m.empBulletsCleared} 发`);
    }
    if (m.empDisrupts > 0) {
      push('disrupt_shock', m.empDisrupts, `打断打卡 ${m.empDisrupts} 次`);
    }
    if (t.wallsBroken > 0) {
      push('wall_breaker', t.wallsBroken, `炸毁迷宫墙 ${t.wallsBroken} 段`);
    }
    if (m.orbitBlocks > 0) {
      push('orbit_shield', m.orbitBlocks, `自动格挡 ${m.orbitBlocks} 发敌弹`);
    }
    if (m.phantomDodges > 0) {
      push('phantom_step', m.phantomDodges, `残影免疫直击 ${m.phantomDodges} 次`);
    }
    if (m.critCount > 0 && t.stats.badges.has('weakpoint_crit')) {
      push('weakpoint_crit', m.critCount, `暴击 ${m.critCount} 次 · 额外伤害 +${Math.round(m.critBonusDamage)}`);
    }
    if (m.ricochetAmpHits > 0) {
      push('ricochet_amp', m.ricochetAmpHits, `弹射增伤命中 ${m.ricochetAmpHits} 发`);
    }
    if (m.armorPiercingBonus >= 5) {
      push('armor_piercing', 1, `破甲穿透累计 +${Math.round(m.armorPiercingBonus)} 伤`);
    }
    if (m.mineHits > 0) {
      push('proximity_mine', m.mineHits, `地雷炸中 ${m.mineHits} 人次`);
    }
    if (m.turretHits > 0) {
      push('mini_turret', m.turretHits, `哨戒炮命中 ${m.turretHits} 发`);
    }
    if (m.bloodHarvestHealed >= 1) {
      push('blood_harvest', 1, `击杀回复 +${Math.round(m.bloodHarvestHealed)} HP/盾`);
    }
    if (m.overhealAbsorbed >= 1) {
      push('overheal_siphon', 1, `过量护盾吸收 ${Math.round(m.overhealAbsorbed)} 伤害`);
    }
    if (m.lifestealHealed >= 5 && t.stats.badges.has('blood_surge')) {
      push('blood_surge', 1, `战斗吸血累计 +${Math.round(m.lifestealHealed)} HP`);
    }

    return {
      round: this.round,
      deathRecap: t.deathRecap,
      badgeImpacts: impacts.slice(0, 8),
    };
  }

  getProphetHints(forPlayerId: string): ProphetHint[] | undefined {
    const viewer = this.tankById.get(forPlayerId);
    if (!viewer || !viewer.alive || !viewer.stats.badges.has('prophet_bounty')) {
      return undefined;
    }
    const hints = this.getGuaranteedUpcomingSpawns().map((s) => ({
      kind: s.kind,
      x: s.x,
      y: s.y,
      inSec: Math.round((s.spawnAt - this.elapsedSec) * 10) / 10,
    }));
    return hints.length > 0 ? hints : undefined;
  }

  flushVfx(): void {
    this.pendingVfx = [];
    this.pendingBulletEvents = [];
  }
}

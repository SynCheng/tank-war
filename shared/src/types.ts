export type AttrKey =
  | 'firepower'
  | 'ballistics'
  | 'fireRate'
  | 'mobility'
  | 'armor'
  | 'tactics'
  | 'precision'
  | 'emp'
  | 'engineering'
  | 'sustain';

export type Attributes = Record<AttrKey, number>;

export type BadgeTier = 'bronze' | 'silver' | 'hof';

export type BadgeId =
  | 'armor_piercing'
  | 'he_splash'
  | 'wall_breaker'
  | 'geometry_master'
  | 'ricochet_amp'
  | 'magnetic_curve'
  | 'double_burst'
  | 'fan_barrage'
  | 'frenzy_reaper'
  | 'nimble_evade'
  | 'tactical_dash'
  | 'phantom_step'
  | 'blast_liner'
  | 'regen_shield'
  | 'unyielding_bastion'
  | 'fast_hack'
  | 'optical_camo'
  | 'prophet_bounty'
  | 'steady_aim'
  | 'weakpoint_crit'
  | 'piercing_sniper'
  | 'disrupt_shock'
  | 'emp_field'
  | 'overload_pulse'
  | 'proximity_mine'
  | 'orbit_shield'
  | 'mini_turret'
  | 'blood_harvest'
  | 'overheal_siphon'
  | 'blood_surge';

export interface BadgeDef {
  id: BadgeId;
  attr: AttrKey;
  threshold: 3 | 6 | 9;
  tier: BadgeTier;
  name: string;
  shortDesc: string;
  desc: string;
}

export type PrimaryGoal = 'capture' | 'hunt' | 'treasure' | 'balanced';
export type EngageStance = 'rush' | 'kite' | 'ricochet' | 'stealth';
export type TargetPriority = 'nearest' | 'low_hp' | 'capturing' | 'bounty';
export type LowHpReaction = 'survive' | 'berserk' | 'suicide_cap';
export type TeamSynergy = 'group' | 'split';

export interface BrainStrategy {
  primaryGoal: PrimaryGoal;
  engageStance: EngageStance;
  targetPriority: TargetPriority;
  lowHpReaction: LowHpReaction;
  teamSynergy: TeamSynergy;
}

export type GameMode = 'ffa' | 'team';

export type GamePace = 'classic' | 'turbo';

export type RoomPresetId = 'classic' | 'turbo' | 'party';

export type PartyMutatorId =
  | 'bounty_hunt'
  | 'fragile_world'
  | 'supply_fiesta'
  | 'mirror_opening'
  | 'rapid_poison'
  | 'chaos_arenas'
  | 'one_life'
  | 'tactical_night';

export type LegacyAiDifficulty = 'rookie' | 'pro' | 'all_star' | 'hof';
export type AiDifficulty = 'low' | 'medium' | 'high' | 'xhigh' | 'ultra';

export type AiPersonaId =
  | 'aggressive_shooter'
  | 'checkpoint_rat'
  | 'heavy_juggernaut'
  | 'ricochet_mage'
  | 'speed_phantom'
  | 'balanced_tactician'
  | 'sniper_precision'
  | 'emp_controller'
  | 'turret_engineer'
  | 'vampire_brawler';

export interface RoomConfig {
  seriesLength?: 0 | 3 | 5;
  mode: GameMode;
  pace: GamePace;
  preset?: RoomPresetId;
  mutators?: PartyMutatorId[];
  prepDurationSec: number;
  respecChestForTeam: boolean;
  teamCount: number; // 2, 3, or 4
  aiDifficulty: AiDifficulty;
  allowManualCommanderOrder?: boolean;
}

export type LobbyStep = 'settings' | 'roster';

export type RoomPhase = 'lobby' | 'launching' | 'prep' | 'battle' | 'round_end' | 'match_end';

export interface RevealedBuild {
  attributes: Attributes;
  strategy: BrainStrategy;
  archetypeTitle: string;
  badges: BadgeId[];
}

export interface PlayerPublicState {
  id: string;
  name: string;
  isBot: boolean;
  botPersona?: AiPersonaId;
  isHost: boolean;
  connected: boolean;
  color: string;
  teamId: number | null;
  commanderHp: number;
  aliveInMatch: boolean;
  ready: boolean;
  rosterReady?: boolean;
  posterId?: string;
  boardId?: string;
  skipSummaryReady?: boolean;
  rematchReady?: boolean;
  respecCoupons: number;
  totalPointsEarned: number;
  killsTotal: number;
  assistsTotal: number;
  capturesTotal: number;
  damageTotal: number;
  winStreak: number;
  lossStreak: number;
  eliminatedRound?: number;
  finalRank?: number;
  revealedBuild?: RevealedBuild;
}

export type TacticalModuleCategory = 'arena' | 'general' | 'underdog';

export type TacticalModuleId =
  | 'overload_insulation'
  | 'portal_phase_guard'
  | 'fragile_breach'
  | 'boost_stabilizer'
  | 'direct_calibrator'
  | 'emergency_repair'
  | 'pickup_radar'
  | 'opening_aegis'
  | 'capture_siphon'
  | 'last_stand_surge'
  | 'underdog_aegis'
  | 'underdog_counter';

export type CommanderOrderId = 'emergency_retreat' | 'all_out_contest' | 'focus_fire';

export interface CommanderOrderConfig {
  orderId: CommanderOrderId;
  autoTrigger: boolean;
}

export interface CommanderOrderRuntimeSnap {
  orderId: CommanderOrderId;
  autoTrigger: boolean;
  used: boolean;
  activeRemainingSec: number;
  triggeredBy?: 'manual' | 'auto';
  canManualTrigger: boolean;
}

export type HornVariant = 'normal' | 'double' | 'glitch' | 'victory';

export interface BattleHornEvent {
  id: number;
  playerId: string;
  playerName: string;
  color: string;
  variant: HornVariant;
  x?: number;
  y?: number;
  isSpectator?: boolean;
}

export type MatchFunAwardId =
  | 'ricochet_phd'
  | 'self_sabotage'
  | 'demolition_chief'
  | 'auto_puncher'
  | 'medical_miracle'
  | 'zone_landlord'
  | 'always_second'
  | 'hazard_mastermind';

export interface MatchFunAward {
  id: MatchFunAwardId;
  title: string;
  subtitle: string;
  playerId: string;
  playerName: string;
  color: string;
  metricText: string;
}

export interface SeriesRecordEntry {
  key: string;
  name: string;
  color: string;
  isTeam: boolean;
  wins: number;
  matches: number;
  totalKills: number;
  awardsCount: number;
}

export interface SessionSeriesState {
  winnerKey?: string;
  matchCount: number;
  leaderboard: SeriesRecordEntry[];
}

export interface PlayerPrivateState {
  attributes: Attributes;
  lockedAttributes: Attributes;
  strategy: BrainStrategy;
  availablePoints: number;
  lockedInterestPoints: number;
  /** F3: Actual settled interest earned in the just-finished round (`null` if viewer did not participate) */
  settledInterestPoints?: number | null;
  winStreak: number;
  lossStreak: number;
  respecCoupons: number;
  archetypeTitle: string;
  badges: BadgeId[];
  reconnectToken: string;
  buildVersion: number;
  lastAckOpId?: string;
  offeredModules?: TacticalModuleId[];
  selectedModule?: TacticalModuleId | null;
  isUnderdogOffer?: boolean;
  commanderOrder?: CommanderOrderConfig;
}

export interface TeamPublicState {
  teamId: number;
  name: string;
  color: string;
  commanderHp: number;
  aliveInMatch: boolean;
}

export interface SelfDeathDamageEntry {
  sourceId: string;
  sourceName: string;
  color: string;
  amount: number;
  cause: KillCause;
}

export interface SelfDeathRecap {
  eliminatedAtSec: number;
  killerId: string | null;
  killerName: string;
  killerColor: string;
  cause: KillCause;
  bounces: number;
  last5sTotal?: number;
  last5sDamage: SelfDeathDamageEntry[];
  tracePoints?: Array<{ x: number; y: number }>;
}

export interface SelfBadgeImpact {
  badgeId: BadgeId;
  triggers: number;
  summary: string;
}

export interface SelfRoundAttribution {
  round: number;
  deathRecap?: SelfDeathRecap;
  badgeImpacts: SelfBadgeImpact[];
}

export interface ObservedPublicClue {
  round: number;
  targetId: string;
  tag: string;
}

export interface BountyInfo {
  targetId: string;
  targetName: string;
  targetColor: string;
  reason: string;
}

export type RoundHighlightKind =
  | 'low_hp_clutch'
  | 'bastion_comeback'
  | 'self_ricochet'
  | 'hazard_reversal'
  | 'triple_ricochet'
  | 'posthumous_kill';

export interface RoundHighlightMeta {
  kind: RoundHighlightKind;
  weight: number;
  title: string;
  subtitle: string;
  timestampSec: number;
  actorId: string;
  actorName: string;
  actorColor: string;
  victimName?: string;
  bounces?: number;
  tracePoints?: Array<{ x: number; y: number }>;
}

export interface RoundSpawnAnchor {
  playerId: string;
  name: string;
  color: string;
  teamId: number | null;
  posterId: string;
  x: number;
  y: number;
  angle: number;
  isBot: boolean;
  aliveInMatch: boolean;
}

export interface RoomStatePayload {
  roomCode: string;
  matchId?: string;
  phase: RoomPhase;
  lobbyStep?: LobbyStep;
  prepFastStartLocked?: boolean;
  round: number;
  phaseEndsAt: number; // epoch ms
  config: RoomConfig;
  players: PlayerPublicState[];
  teams: TeamPublicState[];
  selfId: string;
  selfPrivate?: PlayerPrivateState;
  selfRoundAttribution?: SelfRoundAttribution;
  publicClues?: ObservedPublicClue[];
  pendingDraftStrategy?: BrainStrategy;
  currentMazeId?: number;
  nextArena?: ArenaPreview;
  roundSpawns?: RoundSpawnAnchor[];
  activeBounty?: BountyInfo;
  mirrorOpeningLocked?: boolean;
  lastRoundSummary?: RoundSummary;
  roundHistory?: RoundSummary[];
  champion?: {
    isTeam: boolean;
    id: string;
    name: string;
    color: string;
  };
  matchAwards?: MatchFunAward[];
  series?: SessionSeriesState;
}

export interface WallSegment {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  orientation: 'h' | 'v';
  row: number;
  col: number;
  destructible: boolean;
}

export interface SpawnPoint {
  x: number;
  y: number;
  angle: number;
}

export interface GridPoint {
  col: number;
  row: number;
  x: number;
  y: number;
}

export type MazeTerrainTag = 'corridor' | 'ricochet' | 'hub' | 'balanced';

export type ArenaRuleId =
  | 'classic'
  | 'absorber_walls'
  | 'overload_zones'
  | 'fragile_walls'
  | 'one_way_portals'
  | 'boost_pads'
  | 'energy_canisters';

export interface EnergyCanisterAnchor {
  id: string;
  col: number;
  row: number;
  x: number;
  y: number;
  radius: number;
}

export interface EnergyCanisterSnap {
  id: string;
  x: number;
  y: number;
  radius: number;
  state: 'intact' | 'primed';
  progress: number; // 0..1 while primed
  chainDepth: number;
}

export interface OverloadZoneAnchor {
  id: string;
  col: number;
  row: number;
  x: number;
  y: number;
  radius: number;
}

export interface PortalEndpoint {
  col: number;
  row: number;
  x: number;
  y: number;
}

export interface PortalPairAnchor {
  id: string;
  entry: PortalEndpoint;
  exit: PortalEndpoint;
  radius: number;
}

export type BoostPadDir = 'up' | 'down' | 'left' | 'right';

export interface BoostPadAnchor {
  id: string;
  cells: Array<{ col: number; row: number }>;
  dir: BoostPadDir;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ArenaPreview {
  mazeId: number;
  mazeName: string;
  terrainTag?: MazeTerrainTag;
  terrainLabel?: string;
  ruleId: ArenaRuleId;
  ruleName: string;
  ruleSummary: string;
  tacticalTip: string;
  absorberWallIds: string[];
  overloadZones: OverloadZoneAnchor[];
  fragileWallIds?: string[];
  portals?: PortalPairAnchor[];
  boostPads?: BoostPadAnchor[];
  energyCanisters?: EnergyCanisterAnchor[];
  announcedForRound: number;
}

export type OverloadZonePhase = 'idle' | 'charging' | 'warning' | 'cooldown';

export interface OverloadZoneSnap {
  id: string;
  phase: OverloadZonePhase;
  progress: number; // 0..1
}

export interface MazeDef {
  id: number;
  name: string;
  cols: number;
  rows: number;
  cellSize: number;
  width: number;
  height: number;
  walls: WallSegment[];
  spawns: SpawnPoint[];
  junctions: GridPoint[];
  terrainTag?: MazeTerrainTag;
  terrainLabel?: string;
}

export interface TankSnap {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  angle: number;
  turretAngle: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  ammo: number;
  maxAmmo: number;
  cloaked: boolean;
  invulnerable: boolean;
  dashActive: boolean;
  frenzyActive: boolean;
  frenzyPending?: boolean;
  regenActive: boolean;
  overhealShield?: number;
  slowed?: boolean;
  silenced?: boolean;
  empFieldActive?: boolean;
  orbitShieldAngle?: number | null;
  radius: number;
  killsThisRound: number;
  capturesThisRound: number;
  lastHitAge: number;
  lastFireAge: number;
  teleported?: boolean;
  boosted?: boolean;
  pulseCoreArmed?: boolean;
  resupplyBuffActive?: boolean;
  activeOrder?: CommanderOrderId;
}

export interface BulletSnap {
  id: number;
  x: number;
  y: number;
  radius: number;
  bounces: number;
  isWallBreaker: boolean;
  isHoming: boolean;
  actuallyCurved?: boolean;
  isExplosive: boolean;
  isSniperBeam?: boolean;
  isCrit?: boolean;
  isTurretShot?: boolean;
  color: string;
}

export interface BulletSubEvent {
  bulletId: number;
  subT: number; // 0..1 within current tick
  x: number;
  y: number;
  kind: 'bounce' | 'hit' | 'wall_break' | 'absorb';
  ownerId: string;
  targetId?: string;
  bounces?: number;
}

export interface FinalKillTrace {
  points: Array<{ x: number; y: number }>;
  bounces: number;
  killerName: string;
  victimId: string;
  cause: KillCause;
  color: string;
}

export interface MineSnap {
  id: number;
  ownerId: string;
  x: number;
  y: number;
  radius: number;
  color: string;
  armed: boolean;
}

export interface TurretSnap {
  id: number;
  ownerId: string;
  x: number;
  y: number;
  turretAngle: number;
  hp: number;
  maxHp: number;
  color: string;
  lifeRatio?: number;
}

export interface GoldenWarningSnap {
  x: number;
  y: number;
  inSec: number;
}

export interface CheckpointSnap {
  id: number;
  x: number;
  y: number;
  radius: number;
  kind: 'normal' | 'golden';
  points: number;
  progress: number; // 0..1
  capturingColor: string | null;
  contested: boolean;
  teamBoosted?: boolean;
}

export interface ChestSnap {
  id: number;
  x: number;
  y: number;
  radius: number;
}

export type TacticalPickupKind = 'overload_shield' | 'emergency_resupply' | 'pulse_core';

export interface TacticalPickupWarningSnap {
  kind: TacticalPickupKind;
  x: number;
  y: number;
  inSec: number;
}

export interface TacticalPickupSnap {
  id: number;
  kind: TacticalPickupKind;
  x: number;
  y: number;
  radius: number;
  progress: number; // 0..1
  capturingColor: string | null;
  contested: boolean;
}

export interface PoisonSnap {
  active: boolean;
  warningSec: number;
  centerX: number;
  centerY: number;
  currentRadius: number;
  dps: number;
}

export type VfxType =
  | 'fire'
  | 'hit'
  | 'ricochet'
  | 'explosion'
  | 'wall_break'
  | 'shield_pop'
  | 'dash'
  | 'phantom_dodge'
  | 'capture_done'
  | 'chest_open'
  | 'kill'
  | 'crit_hit'
  | 'sniper_beam'
  | 'emp_pulse'
  | 'mine_boom'
  | 'shield_block'
  | 'turret_deploy'
  | 'lifesteal'
  | 'wall_absorb'
  | 'overload_blast'
  | 'fragile_crack'
  | 'portal_warp'
  | 'pickup_collect'
  | 'pulse_clear'
  | 'commander_order'
  | 'canister_prime'
  | 'canister_blast'
  | 'bounty_claim';

export interface VfxEvent {
  id: number;
  type: VfxType;
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  radius?: number;
  color?: string;
  text?: string;
  actorId?: string;
  targetId?: string;
  subKind?:
    | 'emp_disrupt'
    | 'emp_overload'
    | 'golden_capture'
    | 'shield_gain'
    | 'hp_heal'
    | 'self_kill';
}

export type KillCause =
  | 'direct'
  | 'ricochet'
  | 'splash'
  | 'self_ricochet'
  | 'self_splash'
  | 'poison'
  | 'mine'
  | 'turret'
  | 'sniper'
  | 'hazard'
  | 'canister';

export interface KillFeedItem {
  id: number;
  text: string;
  color: string;
  kind?: 'kill' | 'capture' | 'chest' | 'poison' | 'golden_spawn' | 'hazard' | 'pickup' | 'order' | 'bounty';
  actorId?: string;
  targetId?: string;
  cause?: KillCause;
  bounces?: number;
  isTeamAssist?: boolean;
}

export interface ProphetHint {
  kind: 'normal' | 'golden' | 'chest';
  x: number;
  y: number;
  inSec: number;
}

export interface WreckSnap {
  x: number;
  y: number;
  angle: number;
  color: string;
}

export interface PostBattleBanner {
  winnerName: string;
  winnerColor: string;
  reason: 'elimination' | 'timeout';
  remainingSec: number;
  totalSec: number;
}

export type BattleScheduleTier = 'standard' | 'late_multi' | 'late_duel';

export interface SelfBattleVitals {
  hp: number;
  maxHp: number;
  ammo: number;
  maxAmmo: number;
  shield: number;
}

export interface BattlePrivateState {
  round: number;
  selfVitals?: SelfBattleVitals;
  prophetHints?: ProphetHint[];
  selfDeathRecap?: SelfDeathRecap;
  selfIntentHint?: string;
  pickupRadarHint?: TacticalPickupWarningSnap;
  activeModule?: TacticalModuleId | null;
  activeModuleConsumed?: boolean;
  commanderOrder?: CommanderOrderRuntimeSnap;
}

export interface BattleSnapshot {
  seq: number;
  tickRate: number;
  round: number;
  elapsedSec: number;
  mazeId: number;
  mazeName: string;
  mazeTerrainLabel?: string;
  arenaRuleId?: ArenaRuleId;
  overloadZones?: OverloadZoneSnap[];
  fragileWallHits?: Record<string, number>;
  canisters?: EnergyCanisterSnap[];
  bountyTargetId?: string;
  scheduleTier?: BattleScheduleTier;
  width: number;
  height: number;
  destroyedWallIds: string[];
  tanks: TankSnap[];
  bullets: BulletSnap[];
  checkpoints: CheckpointSnap[];
  chests: ChestSnap[];
  mines?: MineSnap[];
  turrets?: TurretSnap[];
  goldenWarning?: GoldenWarningSnap;
  tacticalPickup?: TacticalPickupSnap;
  tacticalPickupWarning?: TacticalPickupWarningSnap;
  wrecks: WreckSnap[];
  poison: PoisonSnap;
  vfx: VfxEvent[];
  bulletEvents?: BulletSubEvent[];
  finalKillTrace?: FinalKillTrace;
  killFeed: KillFeedItem[];
  prophetHints?: ProphetHint[];
  selfDeathRecap?: SelfDeathRecap;
  selfIntentHint?: string;
  postBattleBanner?: PostBattleBanner;
}

export interface RoundPlayerBreakdown {
  playerId: string;
  playerName: string;
  color: string;
  kills: number;
  assists: number;
  captures: number;
  capturePoints: number;
  chestsEarned?: number;
  damageDealt: number;
  damageTakenHp?: number;
  damageBlockedShield?: number;
  damageTakenByCause?: Partial<Record<KillCause, number>>;
  roundScore: number;
  pointsInterest: number;
  pointsStreak: number;
  pointsAward: number;
  pointsTotalGained: number;
  award?: 'mvp' | 'svp';
  streakKind?: 'win' | 'loss';
  streakCount: number;
  deathCause?: KillCause;
}

export interface RoundPlacementEntry {
  rank: number;
  id: string; // playerId or `team_${teamId}`
  name: string;
  color: string;
  isTeam: boolean;
  previousHp: number;
  hpLost: number;
  remainingHp: number;
  eliminatedNow: boolean;
  pointsBase: number;
  pointsInterest: number;
  pointsStreak: number;
  pointsCapture: number;
  pointsKill: number;
  pointsAward: number;
  pointsTotalGained: number;
  killsThisRound: number;
  assistsThisRound: number;
  capturesThisRound: number;
  chestsThisRound: number;
  damageDealt: number;
  damageTakenHp?: number;
  damageBlockedShield?: number;
  damageTakenByCause?: Partial<Record<KillCause, number>>;
  wallsBroken: number;
  teamAssistCaptures?: number;
  roundScore?: number;
  award?: 'mvp' | 'svp';
  streakKind?: 'win' | 'loss';
  streakCount?: number;
  memberBreakdowns?: RoundPlayerBreakdown[];
  deathCause?: KillCause;
  highlights: string[];
  revealedBuilds?: Array<{
    playerId: string;
    playerName: string;
    color: string;
    build: RevealedBuild;
  }>;
}

export interface RoundAwardInfo {
  playerId: string;
  playerName: string;
  color: string;
  score: number;
  bonusPoints: number;
}

export interface RoundSummary {
  round: number;
  mazeName: string;
  mazeTerrainLabel?: string;
  arenaRuleId?: ArenaRuleId;
  durationSec: number;
  winnerName: string;
  winnerColor: string;
  mvp?: RoundAwardInfo;
  svp?: RoundAwardInfo;
  highlight?: RoundHighlightMeta;
  placements: RoundPlacementEntry[];
}

export interface ComputedTankStats {
  maxHp: number;
  bulletDamage: number;
  bulletSpeed: number;
  maxBounces: number;
  reloadInterval: number;
  maxAmmo: number;
  moveSpeed: number;
  turnSpeed: number;
  captureSpeedMult: number;
  visionRange: number;
  critChance: number;
  critMult: number;
  aimSpreadMult: number;
  hitSlowPct: number;
  debuffResist: number;
  gadgetCdMult: number;
  gadgetPowerMult: number;
  engineeringDamageResistPct: number;
  lifestealPct: number;
  poisonResistPct: number;
  badges: Set<BadgeId>;
}

import type {
  AiDifficulty,
  AiPersonaId,
  Attributes,
  AttrKey,
  BadgeDef,
  BadgeId,
  BattleScheduleTier,
  BrainStrategy,
  ComputedTankStats,
  GameMode,
  GamePace,
  TacticalPickupKind,
} from './types.js';

export interface TacticalPickupMeta {
  kind: TacticalPickupKind;
  name: string;
  shortTag: string;
  desc: string;
  color: string;
}

export const TACTICAL_PICKUP_META: Record<TacticalPickupKind, TacticalPickupMeta> = {
  overload_shield: {
    kind: 'overload_shield',
    name: '过载护盾',
    shortTag: '护盾+30',
    desc: '获得 30 点限时护盾（持续 10s，不提供永久点数）',
    color: '#0284C7',
  },
  emergency_resupply: {
    kind: 'emergency_resupply',
    name: '紧急补给',
    shortTag: '满弹+速装',
    desc: '瞬间装满弹匣，并在 6s 内装填速度提升 35%',
    color: '#D97706',
  },
  pulse_core: {
    kind: 'pulse_core',
    name: '脉冲核心',
    shortTag: '防身清弹',
    desc: '14s 内首次遭遇近距敌方炮弹时，自动爆发 85px 局部清弹',
    color: '#7C3AED',
  },
};

export const TACTICAL_PICKUP_CONSTANTS = {
  MIN_ROUND: 2,
  SPAWN_MIN_SEC: 15.0,
  SPAWN_MAX_SEC: 19.0,
  PUBLIC_WARNING_SEC: 2.5,
  RADAR_EXTRA_SEC: 3.0,
  RADIUS: 24,
  CAPTURE_TIME_SEC: 1.4,
  OVERLOAD_SHIELD_AMOUNT: 30,
  OVERLOAD_SHIELD_SEC: 10.0,
  RESUPPLY_BUFF_SEC: 6.0,
  RESUPPLY_RELOAD_MULT: 0.65,
  PULSE_CORE_SEC: 14.0,
  PULSE_THREAT_RADIUS: 46,
  PULSE_CLEAR_RADIUS: 85,
} as const;

export interface PacePreset {
  id: GamePace;
  name: string;
  shortTag: string;
  commanderStartHp: number;
  openingPoints: number;
  baseRoundPoints: number;
  r1PrepSec: number;
  defaultPrepSec: number;
  roundEndSec: number;
  summary: string;
}

export const PACE_PRESETS: Record<GamePace, PacePreset> = {
  classic: {
    id: 'classic',
    name: '经典竞技',
    shortTag: '经典 100HP',
    commanderStartHp: 100,
    openingPoints: 12,
    baseRoundPoints: 2,
    r1PrepSec: 25,
    defaultPrepSec: 25,
    roundEndSec: 4,
    summary: '100 HP · 开局 12 点 · 保底 +2/轮 · 标准 10–15 分钟深构筑对局',
  },
  turbo: {
    id: 'turbo',
    name: '极速开黑',
    shortTag: '极速 60HP',
    commanderStartHp: 60,
    openingPoints: 15,
    baseRoundPoints: 3,
    r1PrepSec: 20,
    defaultPrepSec: 15,
    roundEndSec: 3,
    summary: '60 HP · 开局 15 点 · 保底 +3/轮 · 整备 20s/15s · 6–8 轮（5–8 分钟）成紫章',
  },
};

export function getPacePreset(pace?: GamePace): PacePreset {
  return pace === 'turbo' ? PACE_PRESETS.turbo : PACE_PRESETS.classic;
}

export const GAME_CONSTANTS = {
  MIN_PLAYERS: 2,
  MAX_PLAYERS: 8,
  COMMANDER_START_HP: 100,
  OPENING_POINTS: 12,
  BASE_ROUND_POINTS: 2,
  INTEREST_UNIT: 6,
  INTEREST_MAX: 3,
  MAX_HOF_LINES: 2,
  ASSIST_WINDOW_SEC: 5.0,
  MVP_BONUS_POINTS: 2,
  SVP_BONUS_POINTS: 1,
  MAX_ATTR_LEVEL: 10,
  DEFAULT_PREP_SEC: 25,
  DEFAULT_AI_DIFFICULTY: 'medium' as AiDifficulty,
  ROUND_END_SEC: 4,
  LAUNCH_ANIM_MS: 1500,
  PREP_FAST_START_MS: 3000,
  BATTLE_END_LINGER_SEC: 2.8,
  MAX_BATTLE_SEC: 80,
  EMPTY_ROOM_GRACE_MS: 25000,

  // Base combat stats
  BASE_HP: 100,
  BASE_DAMAGE: 22,
  DAMAGE_PER_FIREPOWER: 3,
  BASE_BOUNCES: 2,
  BASE_SPEED: 120,
  BASE_TURN_SPEED: 3.6, // rad/s
  BASE_MAG: 3,
  BASE_RELOAD: 1.85, // s per shell
  BASE_BULLET_SPEED: 260, // px/s
  BASE_CAPTURE_TIME: 2.4, // s
  BASE_VISION: 260, // px
  TANK_RADIUS: 14,
  BULLET_RADIUS: 4.5,
  WALL_THICKNESS: 6,
  SELF_DAMAGE_GRACE_SEC: 0.16,
  FIRE_COOLDOWN_SEC: 0.48,
  OPENING_FIRE_HOLD_SEC: 1.2,

  // Dynamic events timing
  CHECKPOINT_FIRST_SEC: 7,
  CHECKPOINT_INTERVAL_MIN: 10,
  CHECKPOINT_INTERVAL_MAX: 13,
  CHECKPOINT_RADIUS: 25,
  GOLDEN_CHECKPOINT_SEC: 25,
  GOLDEN_CHECKPOINT_RADIUS: 30,
  RESPEC_CHEST_MIN_ROUND: 2,
  RESPEC_CHEST_SPAWN_MIN: 12,
  RESPEC_CHEST_SPAWN_MAX: 16,
  RESPEC_CHEST_RADIUS: 16,
  POISON_START_SEC: 38,

  // Engineering & social tuning (v1.4.0)
  ORBIT_SHIELD_BASE_CD_SEC: 11.0,
  MINI_TURRET_BASE_HP: 40,
  MINI_TURRET_LIFETIME_SEC: 16.0,
  HORN_COOLDOWN_MS: 1500,
  HORN_SPECTATOR_COOLDOWN_MS: 4000,
} as const;

export const ATTR_KEYS: AttrKey[] = [
  'firepower',
  'ballistics',
  'fireRate',
  'mobility',
  'armor',
  'tactics',
  'precision',
  'emp',
  'engineering',
  'sustain',
];

export interface AttrMeta {
  key: AttrKey;
  name: string;
  en: string;
  color: string;
  growthDesc: string;
  summary: (level: number) => string;
}

export const ATTRIBUTES_META: Record<AttrKey, AttrMeta> = {
  firepower: {
    key: 'firepower',
    name: '火力',
    en: 'FIREPOWER',
    color: '#EF4444',
    growthDesc: '每点炮弹伤害 +3 (22 → 52)',
    summary: (lvl) => `伤害 ${GAME_CONSTANTS.BASE_DAMAGE + lvl * GAME_CONSTANTS.DAMAGE_PER_FIREPOWER}`,
  },
  ballistics: {
    key: 'ballistics',
    name: '弹道',
    en: 'BALLISTICS',
    color: '#F59E0B',
    growthDesc: '每点弹速 +8%，每 2 点反弹 +1 (2 → 7)',
    summary: (lvl) =>
      `弹速 +${lvl * 8}% · 反弹 ${GAME_CONSTANTS.BASE_BOUNCES + Math.floor(lvl / 2)} 次`,
  },
  fireRate: {
    key: 'fireRate',
    name: '射速',
    en: 'FIRE RATE',
    color: '#EC4899',
    growthDesc: '每点装填 -6%，每 3 点弹匣 +1 (3 → 6)',
    summary: (lvl) =>
      `装填 ${(GAME_CONSTANTS.BASE_RELOAD * Math.pow(0.94, lvl)).toFixed(2)}s · 弹匣 ${
        GAME_CONSTANTS.BASE_MAG + Math.floor(lvl / 3)
      }`,
  },
  mobility: {
    key: 'mobility',
    name: '机动',
    en: 'MOBILITY',
    color: '#10B981',
    growthDesc: '每点移速 +6%，转向 +8%',
    summary: (lvl) => `移速 ${Math.round(GAME_CONSTANTS.BASE_SPEED * (1 + lvl * 0.06))} px/s`,
  },
  armor: {
    key: 'armor',
    name: '装甲',
    en: 'ARMOR',
    color: '#3B82F6',
    growthDesc: '每点最大血量 +15 HP (100 → 250)',
    summary: (lvl) => `血量 ${GAME_CONSTANTS.BASE_HP + lvl * 15} HP`,
  },
  tactics: {
    key: 'tactics',
    name: '战术',
    en: 'TACTICS',
    color: '#8B5CF6',
    growthDesc: '每点打卡速度 +8%，索敌视野 +8%',
    summary: (lvl) => `打卡 +${lvl * 8}% · 视野 +${lvl * 8}%`,
  },
  precision: {
    key: 'precision',
    name: '火控',
    en: 'PRECISION',
    color: '#D97706',
    growthDesc: '每点暴击率 +3% (0→30%)，瞄准误差 -7%',
    summary: (lvl) => `暴击 ${lvl * 3}% · 误差 -${lvl * 7}%`,
  },
  emp: {
    key: 'emp',
    name: '电磁',
    en: 'EMP',
    color: '#0891B2',
    growthDesc: '每点命中减速 +2.5% (1.2s)，控场抗性 +5%',
    summary: (lvl) => `减速 ${(lvl * 2.5).toFixed(1)}% · 抗性 ${lvl * 5}%`,
  },
  engineering: {
    key: 'engineering',
    name: '工程',
    en: 'ENGINEERING',
    color: '#EA580C',
    growthDesc: '每点受击减伤 +0.8%，装置冷却 -6%，装置强度 +10%',
    summary: (lvl) => `减伤 ${(lvl * 0.8).toFixed(1)}% · 冷却 -${lvl * 6}%`,
  },
  sustain: {
    key: 'sustain',
    name: '续航',
    en: 'SUSTAIN',
    color: '#16A34A',
    growthDesc: '每点伤害吸血 +3% (0→30%)，毒圈减伤 +3%',
    summary: (lvl) => `吸血 ${lvl * 3}% · 抗毒 ${lvl * 3}%`,
  },
};

export const BADGES: BadgeDef[] = [
  // 1. Firepower
  {
    id: 'armor_piercing',
    attr: 'firepower',
    threshold: 3,
    tier: 'bronze',
    name: '破甲重弹',
    shortDesc: '附带目标 5% 最大血量穿透伤害',
    desc: '命中额外附加目标最大生命值 5% 的穿透伤害，专克重装坦克。',
  },
  {
    id: 'he_splash',
    attr: 'firepower',
    threshold: 6,
    tier: 'silver',
    name: '高爆溅射',
    shortDesc: '炮弹引爆时造成小范围溅射伤害',
    desc: '炮弹命中或耗尽引爆时产生小范围爆炸，可隔墙角溅射伤害。',
  },
  {
    id: 'wall_breaker',
    attr: 'firepower',
    threshold: 9,
    tier: 'hof',
    name: '拆墙巨炮',
    shortDesc: '每第 3 发变为破墙弹直接炸毁内墙',
    desc: '每第 3 发变为破墙弹，撞击迷宫内墙可直接炸毁该段墙壁开辟新路径。',
  },
  // 2. Ballistics
  {
    id: 'geometry_master',
    attr: 'ballistics',
    threshold: 3,
    tier: 'bronze',
    name: '几何大师',
    shortDesc: 'AI 解锁 2~3 次折射弹道预判盲射',
    desc: 'AI 解锁高阶 2~3 次折射弹道预判，主动利用墙体盲射墙后敌人。',
  },
  {
    id: 'ricochet_amp',
    attr: 'ballistics',
    threshold: 6,
    tier: 'silver',
    name: '越弹越痛',
    shortDesc: '每次反弹伤害 +25%（最多 3 层）',
    desc: '炮弹每反弹 1 次伤害提升 +25%（最多叠加 3 层，最高 +75%）。',
  },
  {
    id: 'magnetic_curve',
    attr: 'ballistics',
    threshold: 9,
    tier: 'hof',
    name: '磁吸折射',
    shortDesc: '反弹后擦过敌人自动轻微追踪拐弯',
    desc: '炮弹至少反弹 1 次后，若擦过敌人附近会自动轻微拐弯追踪目标。',
  },
  // 3. Fire Rate
  {
    id: 'double_burst',
    attr: 'fireRate',
    threshold: 3,
    tier: 'bronze',
    name: '双联点射',
    shortDesc: '每 3 次射击触发 1 次快速 2 连发',
    desc: '每 3 次射击中，有 1 次连续快速发射 2 发炮弹。',
  },
  {
    id: 'fan_barrage',
    attr: 'fireRate',
    threshold: 6,
    tier: 'silver',
    name: '扇形弹幕',
    shortDesc: '齐射 3 发小角度扇形散弹（46% 伤害）',
    desc: '每次开火齐射 3 发小角度扇形散弹（单发伤害调整为 46%），迷宫封路极强。',
  },
  {
    id: 'frenzy_reaper',
    attr: 'fireRate',
    threshold: 9,
    tier: 'hof',
    name: '狂热收割',
    shortDesc: '击杀回满弹匣，下次开火启动 4s 射速翻倍',
    desc: '每次击杀敌人立即补满弹匣，并在存活状态下由下一次开火启动 4 秒射速与装填翻倍（待触发窗口最多保留 4 秒）。',
  },
  // 4. Mobility
  {
    id: 'nimble_evade',
    attr: 'mobility',
    threshold: 3,
    tier: 'bronze',
    name: '灵巧规避',
    shortDesc: 'AI 强化侦测高速来袭弹并提前侧移',
    desc: '大幅强化 AI 主动闪避模块，更早更远感知来袭子弹并提前侧移规避。',
  },
  {
    id: 'tactical_dash',
    attr: 'mobility',
    threshold: 6,
    tier: 'silver',
    name: '战术冲刺',
    shortDesc: '6 秒冷却自动短距冲刺躲弹/抢箱',
    desc: '内置 6 秒冷却的自动短距冲刺，用于躲避致命弹、冲进安全区或抢宝箱。',
  },
  {
    id: 'phantom_step',
    attr: 'mobility',
    threshold: 9,
    tier: 'hof',
    name: '残影滑步',
    shortDesc: '全速体积 -20%，每 5 秒免疫 1 次直击',
    desc: '全速移动时受击体积缩小 20%，且每 5 秒自动免疫 1 次非爆炸直接命中。',
  },
  // 5. Armor
  {
    id: 'blast_liner',
    attr: 'armor',
    threshold: 3,
    tier: 'bronze',
    name: '防爆内衬',
    shortDesc: '自身反弹与溅射误伤大幅减免 70%',
    desc: '自身反弹子弹与高爆溅射造成的误伤减免 70%，极大降低窄道暴毙风险同时保留极端残血反弹悬念。',
  },
  {
    id: 'regen_shield',
    attr: 'armor',
    threshold: 6,
    tier: 'silver',
    name: '自修护盾',
    shortDesc: '脱战 4 秒后每秒回复 6 HP',
    desc: '脱离受伤状态 4 秒后，每秒自动回复 6 点生命值（上限至最大血量）。',
  },
  {
    id: 'unyielding_bastion',
    attr: 'armor',
    threshold: 9,
    tier: 'hof',
    name: '不屈壁垒',
    shortDesc: '非毒致命伤锁 1 HP 无敌 1.25s 并清除敌弹',
    desc: '每小局限触发 1 次：受到非毒圈致命伤害时锁 1 HP 并免疫非毒伤与控制 1.25 秒，同时清除 95px 内周围敌弹（不防毒圈）。',
  },
  // 6. Tactics
  {
    id: 'fast_hack',
    attr: 'tactics',
    threshold: 3,
    tier: 'bronze',
    name: '极速骇入',
    shortDesc: '打卡速度 +25%，离圈 2 秒不归零',
    desc: '打卡读条速度再 +25%，且短暂离开打卡圈 2 秒内进度不归零。',
  },
  {
    id: 'optical_camo',
    attr: 'tactics',
    threshold: 6,
    tier: 'silver',
    name: '光学迷彩',
    shortDesc: '静止或打卡时半隐身，被侦测距离约 -55%',
    desc: '静止或处于打卡圈内时进入半隐身，敌方 AI 发现你的侦测距离缩短约 55%。',
  },
  {
    id: 'prophet_bounty',
    attr: 'tactics',
    threshold: 9,
    tier: 'hof',
    name: '先知赏金',
    shortDesc: '提前 3 秒预知刷新点，打卡额外 +1 点',
    desc: 'AI 提前 3 秒预知下一个打卡点/洗点宝箱坐标并抢跑；每次成功打卡额外多得 +1 点。',
  },
  // 7. Precision
  {
    id: 'steady_aim',
    attr: 'precision',
    threshold: 3,
    tier: 'bronze',
    name: '行进稳射',
    shortDesc: '移动急转开火无散射惩罚，后摇缩短',
    desc: '移动与急转弯时开火完全消除散射惩罚，且开火后摇缩短 18%。',
  },
  {
    id: 'weakpoint_crit',
    attr: 'precision',
    threshold: 6,
    tier: 'silver',
    name: '弱点暴击',
    shortDesc: '暴伤升至 1.6x，打高血/打卡目标暴击翻倍',
    desc: '暴击伤害倍率提升至 1.6x；攻击正在打卡或血量 ≥ 70% 的目标时暴击率翻倍。',
  },
  {
    id: 'piercing_sniper',
    attr: 'precision',
    threshold: 9,
    tier: 'hof',
    name: '穿透狙击弹',
    shortDesc: '每第 4 发变为高速穿透光束，无视部分护盾',
    desc: '每第 4 发炮弹变为极高速穿透光束，可穿透 1 名敌人并无视过量护盾与部分减伤。',
  },
  // 8. EMP
  {
    id: 'disrupt_shock',
    attr: 'emp',
    threshold: 3,
    tier: 'bronze',
    name: '震荡干扰',
    shortDesc: '命中倒退敌人打卡 25% 并短暂拖慢装填',
    desc: '命中敌人可打断其打卡读条（进度倒退 25%）并使其装填速度短暂下降 25%。',
  },
  {
    id: 'emp_field',
    attr: 'emp',
    threshold: 6,
    tier: 'silver',
    name: '电磁力场',
    shortDesc: '周身生成干扰圈，近身敌坦移速转向 -20%',
    desc: '自身周围生成半径 86px 电磁干扰圈，进入圈内的敌方坦克移速与转向速度降低 20%。',
  },
  {
    id: 'overload_pulse',
    attr: 'emp',
    threshold: 9,
    tier: 'hof',
    name: '过载脉冲',
    shortDesc: '每 8 秒释放 EMP 令周围敌人哑火 0.8s 并清弹',
    desc: '每 8 秒自动释放范围 EMP 脉冲，使周围敌人短暂哑火 0.8 秒并清除附近最多 2 发敌弹。',
  },
  // 9. Engineering
  {
    id: 'proximity_mine',
    attr: 'engineering',
    threshold: 3,
    tier: 'bronze',
    name: '感应地雷',
    shortDesc: '每 9 秒沿途埋设 1 颗地雷（上限 2 颗）',
    desc: '每 9 秒（受工程冷却缩减）在行进沿途埋设 1 颗敌方可见的感应地雷，敌坦触碰爆炸并减速 30%（墙体可阻挡触发与溅伤）。',
  },
  {
    id: 'orbit_shield',
    attr: 'engineering',
    threshold: 6,
    tier: 'silver',
    name: '旋转能量盾',
    shortDesc: '每 11 秒生成全向能量盾格挡 1 发敌弹',
    desc: '每 11 秒（受工程冷却缩减）生成 1 面全向绕身旋转能量盾，自动格挡 1 发来袭敌方炮弹（穿透狙击弹破盾并保留 50% 基础伤害）。',
  },
  {
    id: 'mini_turret',
    attr: 'engineering',
    threshold: 9,
    tier: 'hof',
    name: '迷你哨戒炮',
    shortDesc: '路口部署 1 座持续 16 秒的自动哨戒炮协助封路补刀',
    desc: '自动在经过的路口部署 1 座持续 16 秒的迷你哨戒炮协助封路与补刀（可被敌方集火拆毁，到期或被毁后可冷却重建，击杀计入主人）。',
  },
  // 10. Sustain
  {
    id: 'blood_harvest',
    attr: 'sustain',
    threshold: 3,
    tier: 'bronze',
    name: '嗜血回收',
    shortDesc: '每次击杀敌方坦克立刻回复 20% 最大生命',
    desc: '每次击杀敌方坦克时，立即回复自身 20% 最大生命值，滚雪球残局极强。',
  },
  {
    id: 'overheal_siphon',
    attr: 'sustain',
    threshold: 6,
    tier: 'silver',
    name: '过量虹吸',
    shortDesc: '满血溢出吸血转化为最多 35 HP 临时护盾',
    desc: '生命值已满时触发的吸血与击杀回血，将转化为最多 35 HP 的临时过量护盾。',
  },
  {
    id: 'blood_surge',
    attr: 'sustain',
    threshold: 9,
    tier: 'hof',
    name: '浴血狂涌',
    shortDesc: '血量低于 40% 吸血翻倍，命中加快装填',
    desc: '生命值低于 40% 时吸血效率翻倍，且每次开火命中敌人可略微加快当前装填进度。',
  },
];

export const BADGE_BY_ID: Record<BadgeId, BadgeDef> = Object.fromEntries(
  BADGES.map((b) => [b.id, b]),
) as Record<BadgeId, BadgeDef>;

export const DEFAULT_ATTRIBUTES = (): Attributes => ({
  firepower: 0,
  ballistics: 0,
  fireRate: 0,
  mobility: 0,
  armor: 0,
  tactics: 0,
  precision: 0,
  emp: 0,
  engineering: 0,
  sustain: 0,
});

export const DEFAULT_STRATEGY = (): BrainStrategy => ({
  primaryGoal: 'balanced',
  engageStance: 'kite',
  targetPriority: 'nearest',
  lowHpReaction: 'survive',
  teamSynergy: 'group',
});

export const STRATEGY_META = {
  primaryGoal: {
    label: '首要目标',
    options: [
      { value: 'capture', label: '抢点', tip: '优先直奔打卡点刷点数发育' },
      { value: 'hunt', label: '猎杀', tip: '主动搜寻并追击敌方坦克赚人头' },
      { value: 'treasure', label: '寻宝', tip: '最高优先级抢夺洗点宝箱与黄金点' },
      { value: 'balanced', label: '均衡', tip: '根据距离与局势动态权衡目标' },
    ],
  },
  engageStance: {
    label: '交战姿态',
    options: [
      { value: 'rush', label: '贴脸', tip: '冲锋逼近近距离火力压制' },
      { value: 'kite', label: '拉扯', tip: '保持中距走位拉扯消耗' },
      { value: 'ricochet', label: '弹射', tip: '卡墙角寻找折射弹道隔墙打击' },
      { value: 'stealth', label: '苟活', tip: '尽量避开正面交火保命发育' },
    ],
  },
  targetPriority: {
    label: '选敌逻辑',
    options: [
      { value: 'nearest', label: '打近的', tip: '优先攻击距离最近的敌人' },
      { value: 'low_hp', label: '补残血', tip: '优先收割血量最低的残血目标' },
      { value: 'capturing', label: '截打卡', tip: '优先打击正在占领打卡点的敌人' },
      { value: 'bounty', label: '追悬赏', tip: '全场通缉生效时优先挑战可见范围内的悬赏领跑者' },
    ],
  },
  lowHpReaction: {
    label: '残血反应',
    options: [
      { value: 'survive', label: '保命', tip: '血量低于 30% 时迅速脱离战团' },
      { value: 'berserk', label: '拼命', tip: '大幅降低闪避权重全力倾泻火力换人头' },
      { value: 'suicide_cap', label: '临死打卡', tip: '优先冲向可达打卡点搏取额外点数' },
    ],
  },
  teamSynergy: {
    label: '团队协同',
    options: [
      { value: 'group', label: '抱团', tip: '向队友靠拢形成交叉火力' },
      { value: 'split', label: '分推', tip: '与队友错开区域同时控制多点' },
    ],
  },
} as const;

export const VALID_STRATEGY_VALUES = {
  primaryGoal: new Set<string>(STRATEGY_META.primaryGoal.options.map((o) => o.value)),
  engageStance: new Set<string>(STRATEGY_META.engageStance.options.map((o) => o.value)),
  targetPriority: new Set<string>(STRATEGY_META.targetPriority.options.map((o) => o.value)),
  lowHpReaction: new Set<string>(STRATEGY_META.lowHpReaction.options.map((o) => o.value)),
  teamSynergy: new Set<string>(STRATEGY_META.teamSynergy.options.map((o) => o.value)),
};

export const TANK_COLORS = [
  '#E11D48', // Crimson Red
  '#2563EB', // Royal Blue
  '#059669', // Emerald Green
  '#D97706', // Amber Orange
  '#7C3AED', // Vivid Purple
  '#0891B2', // Teal Cyan
  '#DB2777', // Magenta Rose
  '#4F46E5', // Deep Indigo
];

export const TEAM_META = [
  { teamId: 0, name: '赤焰队', color: '#E11D48' },
  { teamId: 1, name: '苍穹队', color: '#2563EB' },
  { teamId: 2, name: '翡翠队', color: '#059669' },
  { teamId: 3, name: '琥珀队', color: '#D97706' },
];

export interface AiDifficultyConfig {
  id: AiDifficulty;
  name: string;
  en: string;
  desc: string;
  macroInterval: number; // s between macro pathing updates
  aimErrorDeg: number; // base angular jitter (deg)
  dodgeScale: number; // multiplier on bullet dodge awareness
  maxRicochetScan: number; // max bounces scanned without Geometry Master
  leadAimFactor: number; // 0..1 target velocity lead prediction
  interruptCapBonus: number; // extra targeting priority on capping enemies
}

export const AI_DIFFICULTY_ORDER: AiDifficulty[] = ['low', 'medium', 'high', 'xhigh', 'ultra'];

export function normalizeAiDifficulty(raw: unknown): AiDifficulty {
  if (raw === 'low' || raw === 'rookie') return 'low';
  if (raw === 'medium' || raw === 'pro') return 'medium';
  if (raw === 'high' || raw === 'all_star') return 'high';
  if (raw === 'xhigh' || raw === 'hof') return 'xhigh';
  if (raw === 'ultra') return 'ultra';
  return 'medium';
}

export const AI_DIFFICULTY_META: Record<AiDifficulty, AiDifficultyConfig> = {
  low: {
    id: 'low',
    name: 'low',
    en: 'LOW',
    desc: '反应较慢，瞄准误差大。',
    macroInterval: 0.45,
    aimErrorDeg: 8.0,
    dodgeScale: 0.35,
    maxRicochetScan: 0,
    leadAimFactor: 0.15,
    interruptCapBonus: 0,
  },
  medium: {
    id: 'medium',
    name: 'medium',
    en: 'MEDIUM',
    desc: '会预判移动，尝试一次反弹。',
    macroInterval: 0.25,
    aimErrorDeg: 3.5,
    dodgeScale: 0.85,
    maxRicochetScan: 1,
    leadAimFactor: 0.5,
    interruptCapBonus: 60,
  },
  high: {
    id: 'high',
    name: 'high',
    en: 'HIGH',
    desc: '更积极躲弹，能找两次反弹路线。',
    macroInterval: 0.15,
    aimErrorDeg: 1.0,
    dodgeScale: 1.15,
    maxRicochetScan: 2,
    leadAimFactor: 0.78,
    interruptCapBonus: 140,
  },
  xhigh: {
    id: 'xhigh',
    name: 'xhigh',
    en: 'XHIGH',
    desc: '快速修正目标，擅长复杂跳弹。',
    macroInterval: 0.09,
    aimErrorDeg: 0.0,
    dodgeScale: 1.38,
    maxRicochetScan: 3,
    leadAimFactor: 0.96,
    interruptCapBonus: 260,
  },
  ultra: {
    id: 'ultra',
    name: 'ultra',
    en: 'ULTRA',
    desc: '同时比较抢点、保命和截击，预判行动后果。',
    macroInterval: 0.075,
    aimErrorDeg: 0.0,
    dodgeScale: 1.5,
    maxRicochetScan: 3,
    leadAimFactor: 1.0,
    interruptCapBonus: 340,
  },
};

export interface AiPersonaConfig {
  id: AiPersonaId;
  name: string;
  tag: string;
  weights: Record<AttrKey, number>;
  strategy: BrainStrategy;
}

export const AI_PERSONAS: Record<AiPersonaId, AiPersonaConfig> = {
  aggressive_shooter: {
    id: 'aggressive_shooter',
    name: '激进射手',
    tag: '火力+射速',
    weights: {
      firepower: 4,
      fireRate: 4,
      armor: 2,
      mobility: 1,
      ballistics: 1,
      tactics: 0,
      precision: 2,
      emp: 0,
      engineering: 0,
      sustain: 1,
    },
    strategy: {
      primaryGoal: 'hunt',
      engageStance: 'rush',
      targetPriority: 'low_hp',
      lowHpReaction: 'survive',
      teamSynergy: 'group',
    },
  },
  checkpoint_rat: {
    id: 'checkpoint_rat',
    name: '打卡老六',
    tag: '战术+机动',
    weights: {
      tactics: 5,
      mobility: 3,
      armor: 2,
      firepower: 1,
      ballistics: 0,
      fireRate: 1,
      precision: 0,
      emp: 2,
      engineering: 1,
      sustain: 1,
    },
    strategy: {
      primaryGoal: 'capture',
      engageStance: 'stealth',
      targetPriority: 'capturing',
      lowHpReaction: 'suicide_cap',
      teamSynergy: 'split',
    },
  },
  heavy_juggernaut: {
    id: 'heavy_juggernaut',
    name: '重装推土机',
    tag: '装甲+火力',
    weights: {
      armor: 5,
      firepower: 4,
      fireRate: 2,
      ballistics: 1,
      mobility: 0,
      tactics: 1,
      precision: 1,
      emp: 1,
      engineering: 1,
      sustain: 3,
    },
    strategy: {
      primaryGoal: 'balanced',
      engageStance: 'rush',
      targetPriority: 'nearest',
      lowHpReaction: 'berserk',
      teamSynergy: 'group',
    },
  },
  ricochet_mage: {
    id: 'ricochet_mage',
    name: '几何弹射师',
    tag: '弹道+装甲',
    weights: {
      ballistics: 5,
      armor: 3,
      firepower: 3,
      fireRate: 1,
      mobility: 1,
      tactics: 0,
      precision: 2,
      emp: 0,
      engineering: 1,
      sustain: 0,
    },
    strategy: {
      primaryGoal: 'hunt',
      engageStance: 'ricochet',
      targetPriority: 'nearest',
      lowHpReaction: 'survive',
      teamSynergy: 'group',
    },
  },
  speed_phantom: {
    id: 'speed_phantom',
    name: '极速鬼影',
    tag: '机动+射速',
    weights: {
      mobility: 5,
      fireRate: 3,
      tactics: 2,
      firepower: 2,
      ballistics: 1,
      armor: 0,
      precision: 2,
      emp: 1,
      engineering: 0,
      sustain: 1,
    },
    strategy: {
      primaryGoal: 'treasure',
      engageStance: 'kite',
      targetPriority: 'low_hp',
      lowHpReaction: 'survive',
      teamSynergy: 'split',
    },
  },
  balanced_tactician: {
    id: 'balanced_tactician',
    name: '全能指挥官',
    tag: '多维运营',
    weights: {
      firepower: 2,
      ballistics: 2,
      fireRate: 2,
      mobility: 2,
      armor: 2,
      tactics: 2,
      precision: 2,
      emp: 2,
      engineering: 2,
      sustain: 2,
    },
    strategy: {
      primaryGoal: 'balanced',
      engageStance: 'kite',
      targetPriority: 'capturing',
      lowHpReaction: 'survive',
      teamSynergy: 'group',
    },
  },
  sniper_precision: {
    id: 'sniper_precision',
    name: '精密狙击手',
    tag: '火控+火力',
    weights: {
      precision: 5,
      firepower: 4,
      ballistics: 2,
      mobility: 2,
      armor: 1,
      fireRate: 1,
      tactics: 1,
      emp: 0,
      engineering: 0,
      sustain: 1,
    },
    strategy: {
      primaryGoal: 'hunt',
      engageStance: 'kite',
      targetPriority: 'capturing',
      lowHpReaction: 'survive',
      teamSynergy: 'group',
    },
  },
  emp_controller: {
    id: 'emp_controller',
    name: '电磁控场手',
    tag: '电磁+战术',
    weights: {
      emp: 5,
      tactics: 3,
      armor: 3,
      mobility: 2,
      fireRate: 2,
      firepower: 1,
      ballistics: 0,
      precision: 1,
      engineering: 2,
      sustain: 1,
    },
    strategy: {
      primaryGoal: 'capture',
      engageStance: 'kite',
      targetPriority: 'capturing',
      lowHpReaction: 'survive',
      teamSynergy: 'group',
    },
  },
  turret_engineer: {
    id: 'turret_engineer',
    name: '阵地工程师',
    tag: '工程+装甲',
    weights: {
      engineering: 5,
      armor: 3,
      tactics: 2,
      firepower: 2,
      emp: 2,
      sustain: 2,
      mobility: 1,
      fireRate: 1,
      ballistics: 0,
      precision: 0,
    },
    strategy: {
      primaryGoal: 'capture',
      engageStance: 'kite',
      targetPriority: 'nearest',
      lowHpReaction: 'survive',
      teamSynergy: 'group',
    },
  },
  vampire_brawler: {
    id: 'vampire_brawler',
    name: '嗜血狂战士',
    tag: '续航+火力',
    weights: {
      sustain: 5,
      firepower: 4,
      armor: 3,
      fireRate: 2,
      mobility: 2,
      precision: 1,
      emp: 1,
      ballistics: 0,
      tactics: 0,
      engineering: 0,
    },
    strategy: {
      primaryGoal: 'hunt',
      engageStance: 'rush',
      targetPriority: 'low_hp',
      lowHpReaction: 'survive',
      teamSynergy: 'group',
    },
  },
};

export const AI_PERSONA_LIST = Object.values(AI_PERSONAS);

export function getUnlockedBadges(attrs: Attributes): BadgeId[] {
  const result: BadgeId[] = [];
  for (const b of BADGES) {
    if ((attrs[b.attr] ?? 0) >= b.threshold) {
      result.push(b.id);
    }
  }
  return result;
}

export function computeTankStats(attrs: Attributes): ComputedTankStats {
  const badges = new Set<BadgeId>(getUnlockedBadges(attrs));
  const precision = attrs.precision ?? 0;
  const emp = attrs.emp ?? 0;
  const engineering = attrs.engineering ?? 0;
  const sustain = attrs.sustain ?? 0;
  const captureBonus = (badges.has('fast_hack') ? 0.25 : 0) + attrs.tactics * 0.08;
  return {
    maxHp: GAME_CONSTANTS.BASE_HP + attrs.armor * 15,
    bulletDamage: GAME_CONSTANTS.BASE_DAMAGE + attrs.firepower * GAME_CONSTANTS.DAMAGE_PER_FIREPOWER,
    bulletSpeed: GAME_CONSTANTS.BASE_BULLET_SPEED * (1 + attrs.ballistics * 0.08),
    maxBounces: GAME_CONSTANTS.BASE_BOUNCES + Math.floor(attrs.ballistics / 2),
    reloadInterval: GAME_CONSTANTS.BASE_RELOAD * Math.pow(0.94, attrs.fireRate),
    maxAmmo: GAME_CONSTANTS.BASE_MAG + Math.floor(attrs.fireRate / 3),
    moveSpeed: GAME_CONSTANTS.BASE_SPEED * (1 + attrs.mobility * 0.06),
    turnSpeed: GAME_CONSTANTS.BASE_TURN_SPEED * (1 + attrs.mobility * 0.08),
    captureSpeedMult: 1 + captureBonus,
    visionRange: GAME_CONSTANTS.BASE_VISION * (1 + attrs.tactics * 0.08),
    critChance: precision * 0.03,
    critMult: badges.has('weakpoint_crit') ? 1.6 : 1.35,
    aimSpreadMult: Math.max(0.25, 1 - precision * 0.07),
    hitSlowPct: emp * 0.025,
    debuffResist: Math.min(0.6, emp * 0.05),
    gadgetCdMult: Math.max(0.65, 1 - engineering * 0.035),
    gadgetPowerMult: 1 + engineering * 0.06,
    engineeringDamageResistPct: Math.min(0.08, engineering * 0.008),
    lifestealPct: sustain * 0.03,
    poisonResistPct: Math.min(0.5, sustain * 0.03),
    badges,
  };
}

export function generate2KArchetype(attrs: Attributes): string {
  const entries = ATTR_KEYS.map((k) => ({ k, v: attrs[k] ?? 0 })).sort((a, b) => b.v - a.v);
  const total = entries.reduce((s, e) => s + e.v, 0);
  if (total === 0) return '白板新兵';

  const top1 = entries[0];
  const top2 = entries[1];
  const activeDims = entries.filter((e) => e.v >= 2).length;
  const spread = top1.v - entries[entries.length - 1].v;

  if (total >= 18 && activeDims >= 6 && spread <= 2) {
    return '十边形全能王';
  }

  // Single dominant HoF build
  if (top1.v >= 9 && top1.v - top2.v >= 4) {
    const pureNames: Record<AttrKey, string> = {
      firepower: '拆迁重炮暴君',
      ballistics: '磁吸几何大师',
      fireRate: '狂热弹幕收割者',
      mobility: '残影极限游侠',
      armor: '不屈钢铁堡垒',
      tactics: '先知打卡老六',
      precision: '穿透狙击死神',
      emp: '过载电磁霸主',
      engineering: '哨戒阵地宗师',
      sustain: '浴血不灭狂魔',
    };
    return pureNames[top1.k];
  }

  // Dual-attribute combinations
  const pair = [top1.k, top2.k].sort().join('+');
  const pairMap: Record<string, string> = {
    'armor+firepower': '重装破阵推土机',
    'ballistics+firepower': '几何拆迁重炮',
    'fireRate+firepower': '暴力倾泻炮台',
    'firepower+mobility': '突袭爆发猎手',
    'firepower+tactics': '暗影重火伏击者',
    'firepower+precision': '重炮精密死神',
    'firepower+sustain': '嗜血重炮狂战',
    'ballistics+fireRate': '折射弹幕风暴',
    'ballistics+mobility': '游走跳弹艺术家',
    'armor+ballistics': '防爆几何炮手',
    'ballistics+tactics': '盲射幽灵狙击手',
    'ballistics+precision': '折射狙击专家',
    'fireRate+mobility': '双联极速狂徒',
    'armor+fireRate': '不死弹幕堡垒',
    'fireRate+tactics': '控场火力特工',
    'fireRate+precision': '连发暴击射手',
    'fireRate+sustain': '狂热吸血机枪',
    'armor+mobility': '冲锋钢铁骑士',
    'mobility+tactics': '隐身打卡老六',
    'armor+tactics': '铁壁占点霸主',
    'armor+engineering': '钢铁阵地堡垒',
    'armor+sustain': '永动重甲巨兽',
    'armor+emp': '重装电磁壁垒',
    'emp+tactics': '干扰截点特工',
    'emp+engineering': '雷区控场工兵',
    'emp+precision': '定身狙击猎手',
    'emp+mobility': '游击电磁幽灵',
    'engineering+tactics': '据点哨戒奇兵',
    'engineering+firepower': '爆破阵地工匠',
    'engineering+sustain': '自守永动工坊',
    'mobility+precision': '灵动稳射游侠',
    'precision+tactics': '暗影弱点狙神',
    'precision+sustain': '穿甲吸血神射',
    'mobility+sustain': '极速嗜血刺客',
  };

  if (top2.v >= 3) {
    if (pairMap[pair]) return pairMap[pair];
    const adj: Record<AttrKey, string> = {
      firepower: '重炮',
      ballistics: '几何',
      fireRate: '连发',
      mobility: '极速',
      armor: '铁壁',
      tactics: '先知',
      precision: '精准',
      emp: '电磁',
      engineering: '工程',
      sustain: '嗜血',
    };
    const role: Record<AttrKey, string> = {
      firepower: '攻坚手',
      ballistics: '弹射师',
      fireRate: '弹幕手',
      mobility: '游侠',
      armor: '铁卫',
      tactics: '特工',
      precision: '狙击手',
      emp: '控场师',
      engineering: '工兵',
      sustain: '狂战',
    };
    return `${adj[top1.k]}${role[top2.k]}`;
  }

  const singleNames: Record<AttrKey, string> = {
    firepower: '高爆攻坚重炮',
    ballistics: '几何折射专家',
    fireRate: '高速弹幕射手',
    mobility: '灵巧规避游侠',
    armor: '防爆重装铁卫',
    tactics: '极速骇入老六',
    precision: '稳态暴击射手',
    emp: '震荡电磁控卫',
    engineering: '地雷哨戒工兵',
    sustain: '嗜血持久战士',
  };
  return singleNames[top1.k];
}

/**
 * Staged TFT/Golden-Spatula style HP loss curve (target 10~15 rounds):
 * - Rank 1 (winner): 0 HP loss
 * - Stage 1 (R1~R3): base 3 + 1 * (rank - 2)
 * - Stage 2 (R4~R6): base 6 + 2 * (rank - 2)
 * - Stage 3 (R7~R9): base 10 + 3 * (rank - 2)
 * - Stage 4 (R10+):  base 14 + 3 * (rank - 2)
 */
export function computeRoundHpLoss(round: number, rank: number): number {
  if (rank <= 1) return 0;
  const offset = Math.max(0, rank - 2);
  if (round <= 3) return 3 + 1 * offset;
  if (round <= 6) return 6 + 2 * offset;
  if (round <= 9) return 10 + 3 * offset;
  return 14 + 3 * offset;
}

/** Interest: short-cycle +1 per 6 unspent points, capped at +3 (18 unspent points). */
export function computeInterestPoints(unspentPoints: number): number {
  if (unspentPoints <= 0) return 0;
  return Math.min(
    GAME_CONSTANTS.INTEREST_MAX,
    Math.floor(unspentPoints / GAME_CONSTANTS.INTEREST_UNIT),
  );
}

/** Tiered NBA-2K style point cost per attribute level: Lv1-3 = 1pt, Lv4-6 = 2pts, Lv7-10 = 3pts. */
export function getAttrLevelStepCost(targetLevel: number): number {
  if (targetLevel <= 3) return 1;
  if (targetLevel <= 6) return 2;
  return 3;
}

/** Point delta needed to move an attribute from `fromLevel` to `toLevel` (negative if lowering). */
export function getAttrCostDelta(fromLevel: number, toLevel: number): number {
  if (toLevel === fromLevel) return 0;
  if (toLevel > fromLevel) {
    let cost = 0;
    for (let lvl = fromLevel + 1; lvl <= toLevel; lvl++) {
      cost += getAttrLevelStepCost(lvl);
    }
    return cost;
  }
  let refund = 0;
  for (let lvl = toLevel + 1; lvl <= fromLevel; lvl++) {
    refund += getAttrLevelStepCost(lvl);
  }
  return -refund;
}

/** Total build points spent across all 10 attributes under tiered 1/2/3 cost. */
export function computeBuildPointCost(attrs: Attributes): number {
  let total = 0;
  for (const k of ATTR_KEYS) {
    const v = attrs[k] ?? 0;
    for (let lvl = 1; lvl <= v; lvl++) {
      total += getAttrLevelStepCost(lvl);
    }
  }
  return total;
}

/** Count how many attributes have reached HoF purple tier (>= 9). */
export function countHofLines(attrs: Attributes): number {
  let count = 0;
  for (const k of ATTR_KEYS) {
    if ((attrs[k] ?? 0) >= 9) count++;
  }
  return count;
}

/** Win/loss streak bonus (paid outside interest cap): 2~3 -> +1, 4~5 -> +2, 6+ -> +3. */
export function computeStreakBonus(streakCount: number): number {
  if (streakCount >= 6) return 3;
  if (streakCount >= 4) return 2;
  if (streakCount >= 2) return 1;
  return 0;
}

/** Round performance score for MVP (+2) & SVP (+1) selection. */
export function computeRoundScore(kills: number, assists: number, capturePoints: number): number {
  return Math.round((kills * 3.0 + assists * 1.5 + capturePoints * 2.0) * 10) / 10;
}

export interface BattleEventSchedule {
  tier: BattleScheduleTier;
  firstNormalSec: number;
  goldenSec: number;
  chestMinSec: number;
  chestMaxSec: number;
  poisonStartSec: number;
  suppressChest: boolean;
}

/**
 * Single source of truth for per-round dynamic event pacing.
 * - R1–R4 (or large team battles): classic growth curve (7s normal / 25s golden / 38s poison).
 * - R5+ multi-unit: accelerated mid-late pacing (5s normal / 15s golden / 24s poison).
 * - R5+ 1v1 duel: early golden objective at 6s to pull both tanks into a decisive clash,
 *   16s poison, and suppresses useless respec chest on guaranteed-final duels.
 */
export function getBattleEventSchedule(
  round: number,
  mode: GameMode,
  startingUnits: number,
  isGuaranteedFinalDuel = false,
): BattleEventSchedule {
  if (round >= 5 && startingUnits === 2 && mode === 'ffa') {
    return {
      tier: 'late_duel',
      firstNormalSec: 14,
      goldenSec: 6,
      chestMinSec: 9,
      chestMaxSec: 11,
      poisonStartSec: 16,
      suppressChest: isGuaranteedFinalDuel,
    };
  }
  // R10+ team rounds end quickly (~12s avg): accelerate golden objective to 12s & poison to 20s
  if (round >= 10 && mode === 'team') {
    return {
      tier: 'late_multi',
      firstNormalSec: 4,
      goldenSec: 12,
      chestMinSec: 8,
      chestMaxSec: 10,
      poisonStartSec: 20,
      suppressChest: isGuaranteedFinalDuel,
    };
  }
  if (round >= 5 && (mode === 'ffa' || startingUnits <= 4 || round >= 7)) {
    return {
      tier: 'late_multi',
      firstNormalSec: 5,
      goldenSec: 15,
      chestMinSec: 9,
      chestMaxSec: 11,
      poisonStartSec: 24,
      suppressChest: isGuaranteedFinalDuel,
    };
  }
  return {
    tier: 'standard',
    firstNormalSec: GAME_CONSTANTS.CHECKPOINT_FIRST_SEC,
    goldenSec: GAME_CONSTANTS.GOLDEN_CHECKPOINT_SEC,
    chestMinSec: GAME_CONSTANTS.RESPEC_CHEST_SPAWN_MIN,
    chestMaxSec: GAME_CONSTANTS.RESPEC_CHEST_SPAWN_MAX,
    poisonStartSec: GAME_CONSTANTS.POISON_START_SEC,
    suppressChest: round < GAME_CONSTANTS.RESPEC_CHEST_MIN_ROUND || isGuaranteedFinalDuel,
  };
}

export function sumAttributes(attrs: Attributes): number {
  return ATTR_KEYS.reduce((acc, k) => acc + (attrs[k] ?? 0), 0);
}

import type { ArenaRuleId, TacticalModuleCategory, TacticalModuleId } from './types.js';

export interface TacticalModuleMeta {
  id: TacticalModuleId;
  name: string;
  shortTag: string;
  category: TacticalModuleCategory;
  arenaRule?: ArenaRuleId;
  desc: string;
  color: string;
}

export const TACTICAL_MODULE_META: Record<TacticalModuleId, TacticalModuleMeta> = {
  // Arena counterplay modules (slot 1 on matching special arena)
  overload_insulation: {
    id: 'overload_insulation',
    name: '过载绝缘',
    shortTag: '过载-55%',
    category: 'arena',
    arenaRule: 'overload_zones',
    desc: '本轮首次受到过载地板伤害减免 55%（26 → 12）',
    color: '#EA580C',
  },
  portal_phase_guard: {
    id: 'portal_phase_guard',
    name: '折跃护膜',
    shortTag: '出传送+18盾',
    category: 'arena',
    arenaRule: 'one_way_portals',
    desc: '本轮首次离开单向传送门后获得 18 点 3.5s 临时护盾',
    color: '#0891B2',
  },
  fragile_breach: {
    id: 'fragile_breach',
    name: '震荡破壁',
    shortTag: '首击2倍破墙',
    category: 'arena',
    arenaRule: 'fragile_walls',
    desc: '本轮首次击中脆性墙视为 2 次命中，抢先撕开掩体',
    color: '#B45309',
  },
  boost_stabilizer: {
    id: 'boost_stabilizer',
    name: '稳定底盘',
    shortTag: '免逆阻+余速',
    category: 'arena',
    arenaRule: 'boost_pads',
    desc: '免疫加速带逆向减速，顺向离开后额外保留 0.5s 加速',
    color: '#059669',
  },
  direct_calibrator: {
    id: 'direct_calibrator',
    name: '直射校准',
    shortTag: '直射弹速+12%',
    category: 'arena',
    arenaRule: 'absorber_walls',
    desc: '吸弹墙战场中，无反弹直射弹速 +12%，首枪装填加快 20%',
    color: '#6366F1',
  },

  // General tactical modules (slot 2 on all maps, slot 1 on classic)
  emergency_repair: {
    id: 'emergency_repair',
    name: '应急维修',
    shortTag: '脱战+22血',
    category: 'general',
    desc: '本轮首次生命低于 55% 且脱伤 2.5s 后回复 22 HP（1 次）',
    color: '#16A34A',
  },
  pickup_radar: {
    id: 'pickup_radar',
    name: '补给雷达',
    shortTag: '早3s预知+快占',
    category: 'general',
    desc: '提前 3s 私密预知战术补给坐标，占领补给速度 +25%',
    color: '#0284C7',
  },
  opening_aegis: {
    id: 'opening_aegis',
    name: '整装护盾',
    shortTag: '开局+18盾',
    category: 'general',
    desc: '开战即获得 18 点 12s 临时护盾，提升前期换血容错',
    color: '#2563EB',
  },
  capture_siphon: {
    id: 'capture_siphon',
    name: '意外收获',
    shortTag: '首占+20血',
    category: 'general',
    desc: '本轮首次完成打卡点或战术补给占领时回复 20 HP',
    color: '#0D9488',
  },

  // Underdog comeback modules (3rd slot for players trailing in HP or cumulative points)
  last_stand_surge: {
    id: 'last_stand_surge',
    name: '最后一搏',
    shortTag: '残血提速+1弹',
    category: 'underdog',
    desc: '本轮首次生命低于 35% 时获得 2.5s 移速 +25% 并瞬间回填 1 弹',
    color: '#DC2626',
  },
  underdog_aegis: {
    id: 'underdog_aegis',
    name: '背水屏障',
    shortTag: '开局+26盾',
    category: 'underdog',
    desc: '开战获得 26 点 15s 临时护盾，顶住高构筑对手爆发',
    color: '#7C3AED',
  },
  underdog_counter: {
    id: 'underdog_counter',
    name: '绝境反击',
    shortTag: '首击高血+14伤',
    category: 'underdog',
    desc: '本轮首次直射命中 >70% 血量敌人时额外附带 14 点伤害（1 次）',
    color: '#E11D48',
  },
};

const ARENA_MODULE_BY_RULE: Partial<Record<ArenaRuleId, TacticalModuleId>> = {
  overload_zones: 'overload_insulation',
  one_way_portals: 'portal_phase_guard',
  fragile_walls: 'fragile_breach',
  boost_pads: 'boost_stabilizer',
  absorber_walls: 'direct_calibrator',
};

const GENERAL_MODULE_POOL: readonly TacticalModuleId[] = [
  'emergency_repair',
  'pickup_radar',
  'opening_aegis',
  'capture_siphon',
];

const UNDERDOG_MODULE_POOL: readonly TacticalModuleId[] = [
  'last_stand_surge',
  'underdog_aegis',
  'underdog_counter',
];

export const ALL_TACTICAL_MODULE_IDS = new Set<TacticalModuleId>(
  Object.keys(TACTICAL_MODULE_META) as TacticalModuleId[],
);

export interface UnderdogStanding {
  id: string;
  commanderHp: number;
  totalPointsEarned: number; // Cumulative earned points (never unspent!) to prevent fake-underdog banking
}

/**
 * Determines whether a participant qualifies for the 3rd comeback module choice.
 * Uses combined Commander HP + cumulative earned points so saving unspent points cannot game the system.
 */
export function isUnderdogForModules(
  selfId: string,
  aliveStandings: readonly UnderdogStanding[],
): boolean {
  if (aliveStandings.length < 2) return false;
  const self = aliveStandings.find((s) => s.id === selfId);
  if (!self) return false;

  const maxHp = Math.max(...aliveStandings.map((s) => s.commanderHp));
  const maxPts = Math.max(...aliveStandings.map((s) => s.totalPointsEarned));
  const hpGap = maxHp - self.commanderHp;
  const ptsGap = maxPts - self.totalPointsEarned;

  // Close 2-way final duel: keep symmetric 2-pick-1 unless genuinely trailing
  if (aliveStandings.length === 2 && hpGap < 10 && ptsGap < 5) {
    return false;
  }

  // Condition A: trailing cumulative economy by >= 6 pts
  if (ptsGap >= 6) return true;

  // Condition B: bottom 40% in Commander HP AND trailing HP leader by >= 15 HP
  if (hpGap >= 15) {
    const sortedByHp = [...aliveStandings].sort((a, b) => a.commanderHp - b.commanderHp);
    const bottomCount = Math.max(1, Math.ceil(aliveStandings.length * 0.4));
    const cutoffHp = sortedByHp[bottomCount - 1].commanderHp;
    if (self.commanderHp <= cutoffHp) return true;
  }

  return false;
}

function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministically draws R2+ Tactical Module choices for a player:
 * - Slot 1: Arena counterplay module matching nextArena (or general module on classic maps)
 * - Slot 2: Distinct general tactical module
 * - Slot 3 (underdogs only): Underdog comeback module
 */
export function generateModuleOffers(
  round: number,
  arenaRuleId: ArenaRuleId,
  playerId: string,
  isUnderdog: boolean,
  roomSeed = '',
  allowRoundOne = false,
): TacticalModuleId[] {
  if (round < 2 && !allowRoundOne) return [];
  const h1 = hashSeed(`${roomSeed}|r${round}|${playerId}|s1`);
  const h2 = hashSeed(`${roomSeed}|r${round}|${playerId}|s2`);
  const h3 = hashSeed(`${roomSeed}|r${round}|${playerId}|s3`);

  const offers: TacticalModuleId[] = [];
  const arenaMod = ARENA_MODULE_BY_RULE[arenaRuleId];
  if (arenaMod) {
    offers.push(arenaMod);
    offers.push(GENERAL_MODULE_POOL[h2 % GENERAL_MODULE_POOL.length]);
  } else {
    const idx1 = h1 % GENERAL_MODULE_POOL.length;
    const idx2 = (idx1 + 1 + (h2 % (GENERAL_MODULE_POOL.length - 1))) % GENERAL_MODULE_POOL.length;
    offers.push(GENERAL_MODULE_POOL[idx1], GENERAL_MODULE_POOL[idx2]);
  }

  if (isUnderdog) {
    offers.push(UNDERDOG_MODULE_POOL[h3 % UNDERDOG_MODULE_POOL.length]);
  }

  return offers;
}

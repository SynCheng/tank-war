import type { GameMode, GamePace, PartyMutatorId, RoomPresetId } from './types.js';

export interface PartyMutatorMeta {
  id: PartyMutatorId;
  name: string;
  shortTag: string;
  desc: string;
  ffaOnly?: boolean;
  accentColor: string;
}

export interface RoomPresetMeta {
  id: RoomPresetId;
  name: string;
  shortTag: string;
  summary: string;
  pace: GamePace;
  accentColor: string;
}

export const MAX_ACTIVE_MUTATORS = 2;

export const PARTY_MUTATOR_ORDER: PartyMutatorId[] = [
  'bounty_hunt',
  'supply_fiesta',
  'fragile_world',
  'chaos_arenas',
  'mirror_opening',
  'rapid_poison',
  'tactical_night',
  'one_life',
];

export const PARTY_MUTATOR_META: Record<PartyMutatorId, PartyMutatorMeta> = {
  bounty_hunt: {
    id: 'bounty_hunt',
    name: '全场通缉',
    shortTag: '领跑悬赏',
    desc: 'R4 起（≥4人混战）自动悬赏领跑者，剩 2 人关闭；终结领跑者立刻获得满弹 + 30 临时护盾 + 25% 生命回复',
    ffaOnly: true,
    accentColor: '#DC2626',
  },
  supply_fiesta: {
    id: 'supply_fiesta',
    name: '补给狂欢',
    shortTag: '双倍补给',
    desc: 'R1 起即刷新一次性战术补给，每轮最多刷新 2 次且提前投放，翻盘拉满',
    accentColor: '#0284C7',
  },
  fragile_world: {
    id: 'fragile_world',
    name: '脆弱世界',
    shortTag: '全图脆墙',
    desc: '所有战场额外将 8 段内墙转为 3 击坍塌脆性墙，战斗越打越开阔',
    accentColor: '#D97706',
  },
  chaos_arenas: {
    id: 'chaos_arenas',
    name: '疯狂机关',
    shortTag: '无纯迷宫',
    desc: '抽图屏蔽经典纯迷宫，100% 抽中 6 类特殊机关战场（含连锁能量罐）',
    accentColor: '#7C3AED',
  },
  mirror_opening: {
    id: 'mirror_opening',
    name: '镜像开局',
    shortTag: '同构开局',
    desc: '首轮全员锁定同一套随机 12 点对称构筑，纯比拼五维大脑与底牌（R2 起恢复自由加点）',
    accentColor: '#0891B2',
  },
  rapid_poison: {
    id: 'rapid_poison',
    name: '极限生存',
    shortTag: '极速缩毒',
    desc: '毒圈提前 40% 启动并加速收缩 30%，零拖沓高强度死斗',
    accentColor: '#16A34A',
  },
  tactical_night: {
    id: 'tactical_night',
    name: '随机战术夜',
    shortTag: 'R1三选一',
    desc: 'R1 起全员每轮固定享 3 选 1 本轮战术模块',
    accentColor: '#9333EA',
  },
  one_life: {
    id: 'one_life',
    name: '一命定胜负',
    shortTag: '单轮决胜',
    desc: '全员 1 HP + 24 点开局直入中后期单轮生死战，一局定总冠军',
    accentColor: '#E11D48',
  },
};

export const ALL_PARTY_MUTATOR_IDS = new Set<PartyMutatorId>(PARTY_MUTATOR_ORDER);

/** Mutually incompatible pairs that cannot be enabled simultaneously. */
export const MUTATOR_CONFLICTS: Record<PartyMutatorId, readonly PartyMutatorId[]> = {
  bounty_hunt: ['one_life'],
  supply_fiesta: [],
  fragile_world: [],
  chaos_arenas: [],
  mirror_opening: ['one_life'],
  rapid_poison: [],
  tactical_night: [],
  one_life: ['bounty_hunt', 'mirror_opening'],
};

export const ROOM_PRESET_ORDER: RoomPresetId[] = ['classic', 'turbo', 'party'];

export const ROOM_PRESET_META: Record<RoomPresetId, RoomPresetMeta> = {
  classic: {
    id: 'classic',
    name: '经典竞技',
    shortTag: '经典 100HP',
    summary: '100 HP · 零派对规则干扰 · 标准 10–15 分钟深构筑竞技',
    pace: 'classic',
    accentColor: '#2563EB',
  },
  turbo: {
    id: 'turbo',
    name: '极速开黑',
    shortTag: '极速 60HP',
    summary: '60 HP · 开局 15 点 · 6–8 轮快节奏成型，零派对规则',
    pace: 'turbo',
    accentColor: '#D97706',
  },
  party: {
    id: 'party',
    name: '欢乐派对',
    shortTag: '派对狂欢',
    summary: '极速节奏 + 全场通缉（组队换疯狂机关）+ 补给狂欢，拉满开黑名场面',
    pace: 'turbo',
    accentColor: '#E11D48',
  },
};

export function isValidRoomPresetId(raw: unknown): raw is RoomPresetId {
  return raw === 'classic' || raw === 'turbo' || raw === 'party';
}

export function getMutatorConflictReason(
  candidate: PartyMutatorId,
  active: readonly PartyMutatorId[],
  mode: GameMode,
): string | null {
  const meta = PARTY_MUTATOR_META[candidate];
  if (meta.ffaOnly && mode === 'team') {
    return '仅自由混战 (FFA) 模式可用';
  }
  for (const existing of active) {
    if (existing === candidate) continue;
    if (MUTATOR_CONFLICTS[candidate].includes(existing)) {
      return `与「${PARTY_MUTATOR_META[existing].name}」互斥`;
    }
  }
  if (!active.includes(candidate) && active.length >= MAX_ACTIVE_MUTATORS) {
    return `每局最多同时启用 ${MAX_ACTIVE_MUTATORS} 项派对规则`;
  }
  return null;
}

export function sanitizeMutators(
  raw: readonly unknown[] | undefined | null,
  mode: GameMode,
): PartyMutatorId[] {
  if (!Array.isArray(raw)) return [];
  const out: PartyMutatorId[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !ALL_PARTY_MUTATOR_IDS.has(item as PartyMutatorId)) {
      continue;
    }
    const id = item as PartyMutatorId;
    if (out.includes(id)) continue;
    if (PARTY_MUTATOR_META[id].ffaOnly && mode === 'team') continue;
    if (out.some((existing) => MUTATOR_CONFLICTS[id].includes(existing))) continue;
    out.push(id);
    if (out.length >= MAX_ACTIVE_MUTATORS) break;
  }
  return out;
}

export function getPresetDefaultMutators(
  preset: RoomPresetId,
  mode: GameMode,
): PartyMutatorId[] {
  if (preset !== 'party') return [];
  return mode === 'team' ? ['chaos_arenas', 'supply_fiesta'] : ['bounty_hunt', 'supply_fiesta'];
}

export function detectRoomPreset(
  pace: GamePace,
  mutators: readonly PartyMutatorId[],
): RoomPresetId {
  if (mutators.length > 0) return 'party';
  return pace === 'turbo' ? 'turbo' : 'classic';
}

export const BOUNTY_CONSTANTS = {
  MIN_ROUND: 4,
  MIN_ALIVE_PLAYERS: 4,
  MIN_LEAD_GAP: 0.09,
  REWARD_SHIELD: 30,
  REWARD_SHIELD_SEC: 10.0,
  REWARD_HEAL_RATIO: 0.25,
} as const;

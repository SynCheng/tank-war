import { ARENA_RULE_META, ENERGY_CANISTER_CONSTANTS, OVERLOAD_ZONE_CONSTANTS } from './arenaRules.js';
import { COMMANDER_ORDER_META, COMMANDER_ORDER_ORDER } from './commanderOrders.js';
import { GAME_CONSTANTS, getPacePreset } from './config.js';
import { PARTY_MUTATOR_META, PARTY_MUTATOR_ORDER } from './partyMutators.js';
import type {
  ArenaPreview,
  ArenaRuleId,
  CommanderOrderId,
  GameMode,
  GamePace,
  PartyMutatorId,
  RoomConfig,
  RoomPhase,
} from './types.js';

export const APP_VERSION = '2.0.1';

export interface ArenaRuleCardSpec {
  id: ArenaRuleId;
  title: string;
  headline: string;
  visualCue: string;
  counterplay: string;
  teamCaution?: string;
}

export const ARENA_RULEBOOK_CARDS: Record<ArenaRuleId, ArenaRuleCardSpec> = {
  classic: {
    id: 'classic',
    title: ARENA_RULE_META.classic.name,
    headline: '标准全反射墙体，凭几何反弹与走位博弈。',
    visualCue: '深色标准迷宫墙，普通炮弹可反弹 2 次（弹道属性可提升至 7 次）。',
    counterplay: '卡墙角寻找折射线，或围绕打卡点布设交叉火力。',
  },
  absorber_walls: {
    id: 'absorber_walls',
    title: ARENA_RULE_META.absorber_walls.name,
    headline: '靛蓝吸能内墙直接吞噬普通/磁吸/高爆弹道，不反弹、不溅射。',
    visualCue: '带靛蓝吸能纹理的特殊内墙，炮弹触墙瞬间湮灭。',
    counterplay: '切直射/贴脸姿态绕开吸弹墙，或点出火力 9「拆墙巨炮」直接轰碎。',
  },
  overload_zones: {
    id: 'overload_zones',
    title: ARENA_RULE_META.overload_zones.name,
    headline: `中路高价值路口充能 ${OVERLOAD_ZONE_CONSTANTS.DWELL_SEC}s 后进入 ${OVERLOAD_ZONE_CONSTANTS.WARNING_SEC}s 预警，引爆造成 ${OVERLOAD_ZONE_CONSTANTS.DAMAGE} 点环境伤。`,
    visualCue: '琥珀橙圆环随停留蓄能，红闪锁定后必然引爆。',
    counterplay: '红闪立刻撤出圈外，或引诱追兵踏入充能区吃爆炸伤害。',
  },
  fragile_walls: {
    id: 'fragile_walls',
    title: ARENA_RULE_META.fragile_walls.name,
    headline: '中路裂纹承重墙承受 3 发普通炮弹即坍塌，动态打通新通道。',
    visualCue: '琥珀裂纹内墙，随受击加深裂痕（火力 9 破墙弹 1 击即毁）。',
    counterplay: '主动拆开关键死角压制蹲点对手，或提前预判掩体坍塌后的撤离路线。',
  },
  one_way_portals: {
    id: 'one_way_portals',
    title: ARENA_RULE_META.one_way_portals.name,
    headline: '单向折跃门将坦克瞬间传至对角侧翼（个人冷却 6s，出口占满暂缓）。',
    visualCue: '青蓝脉冲入口与定向出口，仅传送坦克不传送炮弹。',
    counterplay: '残血脱战或绕后抢黄金点极强，守阵地时留意出口方向奇袭。',
  },
  boost_pads: {
    id: 'boost_pads',
    title: ARENA_RULE_META.boost_pads.name,
    headline: '顺向走廊加速带提供封顶提速，重装慢车获益最明显；逆向略减速。',
    visualCue: '翠绿箭头流动带，顺着箭头方向行驶获得明显加速。',
    counterplay: '借加速带高速转点抢中路，也可在出口提前架炮拦截。',
  },
  energy_canisters: {
    id: 'energy_canisters',
    title: ARENA_RULE_META.energy_canisters.name,
    headline: `中路 3 枚能量罐受击后 ${ENERGY_CANISTER_CONSTANTS.PRIMED_SEC}s 引爆（基础 ${ENERGY_CANISTER_CONSTANTS.BASE_DAMAGE} 伤），最多触发 2 级连锁爆炸。`,
    visualCue: '绯红菱形核心罐体，受击亮起扩散预警圈并引燃邻近罐体。',
    counterplay: '绝不贴罐蹲点；发现敌车靠近罐体时主动点爆制造连爆翻盘。',
    teamCaution: '组队提示：炮弹无直接友伤，但队友引爆的能量罐爆炸仍会对己方造成伤害！',
  },
};

export interface ContextualRulebook {
  version: string;
  inRoom: boolean;
  mode: GameMode;
  pace: GamePace;
  paceLabel: string;
  commanderStartHp: number;
  openingPoints: number;
  baseRoundPoints: number;
  prepDurationSec: number;
  roundEndSec: number;
  allowManualCommanderOrder: boolean;
  activeMutators: PartyMutatorId[];
  isOneLife: boolean;
  isMirrorOpening: boolean;
  round: number;
  phase?: RoomPhase;
  activeArenaCard: ArenaRuleCardSpec;
  teamCanisterWarning: boolean;
  unlockedSystems: {
    tacticalModules: boolean;
    tacticalPickups: boolean;
    commanderOrders: boolean;
    bountyHunt: boolean;
    respecChests: boolean;
  };
}

export function buildContextualRulebook(opts?: {
  config?: RoomConfig | null;
  nextArena?: ArenaPreview | null;
  phase?: RoomPhase;
  round?: number;
}): ContextualRulebook {
  const config = opts?.config ?? null;
  const inRoom = Boolean(config);
  const mode: GameMode = config?.mode ?? 'ffa';
  const pace: GamePace = config?.pace ?? 'classic';
  const pacePreset = getPacePreset(pace);
  const activeMutators: PartyMutatorId[] = config?.mutators ? [...config.mutators] : [];
  const isOneLife = activeMutators.includes('one_life');
  const isMirrorOpening = activeMutators.includes('mirror_opening');
  const round = opts?.round ?? 1;
  const allowManualCommanderOrder = config?.allowManualCommanderOrder ?? true;

  const commanderStartHp = isOneLife ? 1 : pacePreset.commanderStartHp;
  const openingPoints = isOneLife ? 24 : pacePreset.openingPoints;
  const baseRoundPoints = pacePreset.baseRoundPoints;
  const prepDurationSec = config?.prepDurationSec ?? pacePreset.defaultPrepSec;
  const roundEndSec = pacePreset.roundEndSec;

  const arenaRuleId: ArenaRuleId = opts?.nextArena?.ruleId ?? 'classic';
  const activeArenaCard = ARENA_RULEBOOK_CARDS[arenaRuleId];

  return {
    version: APP_VERSION,
    inRoom,
    mode,
    pace,
    paceLabel: isOneLife ? '一命定胜负' : pacePreset.name,
    commanderStartHp,
    openingPoints,
    baseRoundPoints,
    prepDurationSec,
    roundEndSec,
    allowManualCommanderOrder,
    activeMutators,
    isOneLife,
    isMirrorOpening,
    round,
    phase: opts?.phase,
    activeArenaCard,
    teamCanisterWarning: mode === 'team',
    unlockedSystems: {
      tacticalModules:
        activeMutators.includes('tactical_night') || !inRoom || round >= 2,
      tacticalPickups:
        activeMutators.includes('supply_fiesta') || !inRoom || round >= 2,
      commanderOrders: true,
      bountyHunt: activeMutators.includes('bounty_hunt') && mode === 'ffa',
      respecChests: !isOneLife && (!inRoom || round >= GAME_CONSTANTS.RESPEC_CHEST_MIN_ROUND),
    },
  };
}

export interface RulebookValidationResult {
  ok: boolean;
  errors: string[];
}

/**
 * Automated coverage check invoked by tests when adding mechanics, mutators, or orders.
 */
export function validateRulebookCoverage(): RulebookValidationResult {
  const errors: string[] = [];

  const arenaIds = Object.keys(ARENA_RULE_META) as ArenaRuleId[];
  for (const id of arenaIds) {
    const card = ARENA_RULEBOOK_CARDS[id];
    if (!card) {
      errors.push(`Missing ARENA_RULEBOOK_CARDS entry for arena rule: ${id}`);
    } else if (!card.headline || !card.visualCue || !card.counterplay) {
      errors.push(`Incomplete ARENA_RULEBOOK_CARDS text for arena rule: ${id}`);
    }
  }

  if (!ARENA_RULEBOOK_CARDS.energy_canisters.headline.includes(String(ENERGY_CANISTER_CONSTANTS.BASE_DAMAGE))) {
    errors.push('energy_canisters headline does not match ENERGY_CANISTER_CONSTANTS.BASE_DAMAGE');
  }
  if (!ARENA_RULEBOOK_CARDS.overload_zones.headline.includes(String(OVERLOAD_ZONE_CONSTANTS.DAMAGE))) {
    errors.push('overload_zones headline does not match OVERLOAD_ZONE_CONSTANTS.DAMAGE');
  }

  for (const mutId of PARTY_MUTATOR_ORDER) {
    if (!PARTY_MUTATOR_META[mutId]?.desc) {
      errors.push(`Missing PARTY_MUTATOR_META description for: ${mutId}`);
    }
  }

  for (const orderId of COMMANDER_ORDER_ORDER as CommanderOrderId[]) {
    if (!COMMANDER_ORDER_META[orderId]?.shortDesc) {
      errors.push(`Missing COMMANDER_ORDER_META description for: ${orderId}`);
    }
  }

  return { ok: errors.length === 0, errors };
}

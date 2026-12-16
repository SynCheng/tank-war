import type { CommanderOrderConfig, CommanderOrderId } from './types.js';

export interface CommanderOrderMeta {
  id: CommanderOrderId;
  name: string;
  shortLabel: string;
  shortDesc: string;
  autoTriggerDesc: string;
  color: string;
  durationSec: number;
}

export const COMMANDER_ORDER_DURATION_SEC = 3.0;

export const COMMANDER_ORDER_ORDER: CommanderOrderId[] = [
  'emergency_retreat',
  'all_out_contest',
  'focus_fire',
];

export const DEFAULT_COMMANDER_ORDER: CommanderOrderConfig = {
  orderId: 'emergency_retreat',
  autoTrigger: true,
};

export const COMMANDER_ORDER_META: Record<CommanderOrderId, CommanderOrderMeta> = {
  emergency_retreat: {
    id: 'emergency_retreat',
    name: '紧急撤离',
    shortLabel: '撤离',
    shortDesc: '3 秒内放弃非必要争夺，最高权重寻掩体并远离威胁与充能过载区',
    autoTriggerDesc: '残血 ≤35% 受威胁，或身处充能过载区（≤0.6s）且血量 ≤65% 时自动启动',
    color: '#0284C7',
    durationSec: COMMANDER_ORDER_DURATION_SEC,
  },
  all_out_contest: {
    id: 'all_out_contest',
    name: '全力争夺',
    shortLabel: '争夺',
    shortDesc: '3 秒内大幅提高打卡点、黄金点、战术补给与宝箱争夺权重，压低游走退让',
    autoTriggerDesc: '黄金点或战术补给在 220px 内刷新（或场上未归属）且血量 >30% 时自动启动',
    color: '#D97706',
    durationSec: COMMANDER_ORDER_DURATION_SEC,
  },
  focus_fire: {
    id: 'focus_fire',
    name: '集中火力',
    shortLabel: '集火',
    shortDesc: '3 秒内锁定最优可见敌坦（优先残血/占点者），抑制目标摇摆全力追击输出',
    autoTriggerDesc: '210px 内可见敌坦血量 ≤45% 或正在占点且自身有弹药时自动启动',
    color: '#DC2626',
    durationSec: COMMANDER_ORDER_DURATION_SEC,
  },
};

export function isValidCommanderOrderId(raw: unknown): raw is CommanderOrderId {
  return (
    raw === 'emergency_retreat' ||
    raw === 'all_out_contest' ||
    raw === 'focus_fire'
  );
}

export function cloneCommanderOrderConfig(
  cfg?: Partial<CommanderOrderConfig> | null,
): CommanderOrderConfig {
  return {
    orderId: isValidCommanderOrderId(cfg?.orderId)
      ? cfg.orderId
      : DEFAULT_COMMANDER_ORDER.orderId,
    autoTrigger:
      typeof cfg?.autoTrigger === 'boolean'
        ? cfg.autoTrigger
        : DEFAULT_COMMANDER_ORDER.autoTrigger,
  };
}

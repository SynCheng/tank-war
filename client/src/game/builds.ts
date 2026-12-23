import {
  ATTR_KEYS, DEFAULT_ATTRIBUTES, GAME_CONSTANTS, VALID_STRATEGY_VALUES,
  computeBuildPointCost, countHofLines, type Attributes, type BrainStrategy,
} from '@tank-war/shared';
import { safeLocalGet } from '../storage';

export const OPENINGS = [
  { name: '重甲反击', tip: '脱战修复，扛住第一波', attrs: { ...DEFAULT_ATTRIBUTES(), armor: 6, firepower: 3 } },
  { name: '机动游击', tip: '自动冲刺，躲弹抢箱', attrs: { ...DEFAULT_ATTRIBUTES(), mobility: 6, armor: 3 } },
  { name: '均衡发展', tip: '四枚铜章，方便转型', attrs: { ...DEFAULT_ATTRIBUTES(), armor: 3, mobility: 3, firepower: 3, engineering: 3 } },
];

export interface SavedBuild {
  name: string;
  attrs: Attributes;
  strategy: BrainStrategy;
}

export function buildIssue(attrs: Attributes, budget: number, floor: Attributes): string {
  for (const key of ATTR_KEYS) {
    const level = attrs[key];
    if (!Number.isInteger(level) || level < 0 || level > GAME_CONSTANTS.MAX_ATTR_LEVEL) return '属性等级无效';
    if (level < floor[key]) return '包含已锁定的属性，请先进入洗点草稿';
  }
  if (countHofLines(attrs) > GAME_CONSTANTS.MAX_HOF_LINES) return '超过紫章上限';
  const cost = computeBuildPointCost(attrs);
  return cost > budget ? '还差 ' + (cost - budget) + ' 点' : '';
}

export function readBuilds(key: string): SavedBuild[] {
  try {
    const items: SavedBuild[] = JSON.parse(safeLocalGet(key) ?? '[]');
    return items.filter(b => b && typeof b.name === 'string' && b.attrs && b.strategy &&
      !buildIssue(b.attrs, Infinity, DEFAULT_ATTRIBUTES()) &&
      (Object.keys(VALID_STRATEGY_VALUES) as (keyof BrainStrategy)[])
        .every(k => VALID_STRATEGY_VALUES[k].has(b.strategy[k]))).slice(0, 12);
  } catch {
    return [];
  }
}

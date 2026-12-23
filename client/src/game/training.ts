import {
  AI_PERSONA_LIST, AI_PERSONAS, ATTR_KEYS, DEFAULT_ATTRIBUTES, GAME_CONSTANTS, MAZES,
  type AiPersonaId, type CommanderOrderConfig, type Attributes, type BrainStrategy, type BattleSnapshot,
  countHofLines, getAttrLevelStepCost,
} from '@tank-war/shared';
import { safeLocalGet, safeLocalSet } from '../storage';

export interface Scenario {
  mazeId: number;
  opponent: AiPersonaId;
  budget: number;
  seed: number;
}
export interface Practice extends Scenario {
  commanderOrder: CommanderOrderConfig;
  attributes: Attributes;
  strategy: BrainStrategy;
}
export interface PracticeFrame {
  snapshot: BattleSnapshot;
  triggeredBy?: 'auto' | 'manual';
  won?: boolean;
  damage?: number;
}

export function daily(now = Date.now()) {
  const day = Math.floor((now + 8 * 3600_000) / 86400_000);
  return {
    day,
    mazeId: MAZES[day % MAZES.length].id,
    opponent: AI_PERSONA_LIST[(day * 7 + Math.floor(day / MAZES.length)) % AI_PERSONA_LIST.length].id,
    budget: [12, 15, 24][day % 3],
    seed: day * 7919,
  };
}

// Spend the same budget as the player, prioritising the opponent's primary and secondary lines.
export function opponentBuild({opponent, budget}: Scenario) {
  const weights = AI_PERSONAS[opponent].weights;
  const priority = [...ATTR_KEYS].sort((a,b) => weights[b] - weights[a]);
  const attrs = DEFAULT_ATTRIBUTES();
  const focus = priority.slice(0, GAME_CONSTANTS.MAX_HOF_LINES);
  for (const [goal, keys] of [[6, focus], [9, focus], [6, priority], [GAME_CONSTANTS.MAX_ATTR_LEVEL, priority]] as const) {
    for (const key of keys) {
      while (attrs[key] < goal) {
        if (attrs[key] === 8 && countHofLines(attrs) >= GAME_CONSTANTS.MAX_HOF_LINES) break;
        const step = getAttrLevelStepCost(attrs[key] + 1);
        if (step > budget) break;
        budget -= step;
        attrs[key]++;
      }
    }
  }
  return attrs;
}

export const FRAMES = [
  { days: 0, name: '原色', color: 'transparent' },
  { days: 1, name: '熔铜', color: '#d65a19' },
  { days: 3, name: '深海', color: '#0577bc' },
  { days: 7, name: '极光', color: '#854cd3' },
];

const progressKey = (id: string) => 'tankwar_daily_v1_' + id;
export function readProgress(id: string) {
  try {
    const value = JSON.parse(safeLocalGet(progressKey(id)) ?? '{}');
    const wins = Number.isSafeInteger(value.wins) && value.wins >= 0 ? value.wins as number : 0;
    const frame = FRAMES.findIndex(f => f.days <= wins && f.name === value.frame);
    return { wins, last: Number(value.last) || 0, frame: Math.max(0, frame) };
  } catch { return { wins: 0, last: 0, frame: 0 }; }
}

export function recordPractice(id: string, change: { day: number } | { frame: number }) {
  const state = readProgress(id);
  if ('day' in change && change.day > state.last) {
    state.wins++;
    state.last = change.day;
  }
  if ('frame' in change && FRAMES[change.frame]?.days <= state.wins) state.frame = change.frame;
  safeLocalSet(progressKey(id), JSON.stringify({...state, frame: FRAMES[state.frame].name}));
  return state;
}

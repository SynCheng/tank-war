import { MAZE_BY_ID, MAZES } from './mazes.js';
import type { ArenaPreview, ArenaRuleId, OverloadZoneAnchor } from './types.js';

export interface ArenaRuleMeta {
  id: ArenaRuleId;
  name: string;
  shortTag: string;
  summary: string;
  tacticalTip: string;
  accentColor: string;
}

export const ARENA_RULE_META: Record<ArenaRuleId, ArenaRuleMeta> = {
  classic: {
    id: 'classic',
    name: '经典迷宫',
    shortTag: '经典',
    summary: '无特殊场地机关，标准墙体全反射规则',
    tacticalTip: '按常规节奏博弈，利用墙角与地形视野发挥主构筑优势',
    accentColor: '#64748b',
  },
  absorber_walls: {
    id: 'absorber_walls',
    name: '吸弹墙战场',
    shortTag: '吸弹墙',
    summary: '紫蓝吸能内墙直接吞噬普通/磁吸/高爆炮弹（不反弹、不溅射）；仅火力9「破墙巨炮」可击毁',
    tacticalTip: '克制纯弹射与磁吸折射；可切换直射/拉扯/突进姿态，或用破墙打通缺口',
    accentColor: '#6366f1',
  },
  overload_zones: {
    id: 'overload_zones',
    name: '过载地板',
    shortTag: '过载区',
    summary: '中路高价值路口设 2 处过载区：坦克停留 2.2s 启动 1.0s 不可逆预警，引爆造成 26 点环境伤害（冷却 8s）',
    tacticalTip: '克制长期蹲点与无脑抢位；预警一旦触发立即撤离，或借机诱敌吃伤',
    accentColor: '#ea580c',
  },
};

export const OVERLOAD_ZONE_CONSTANTS = {
  DWELL_SEC: 2.2,
  DECAY_RATE: 2.0, // decay multiplier when empty during charging
  WARNING_SEC: 1.0,
  COOLDOWN_SEC: 8.0,
  DAMAGE: 26,
  DEFAULT_RADIUS: 36,
} as const;

export interface ArenaRuleConfig {
  mazeId: number;
  ruleId: ArenaRuleId;
  absorberWallIds: readonly string[];
  overloadZones: readonly OverloadZoneAnchor[];
}

interface RawArenaBinding {
  ruleId: ArenaRuleId;
  absorberWallIds?: string[];
  overloadCells?: Array<{ col: number; row: number; radius?: number }>;
}

/**
 * Fixed 5 + 5 + 10 arena rule binding across the 20 deterministic mazes:
 * - 5 Absorber Walls maps: #04, #07, #11, #17, #19 (covers balanced/hub/ricochet/corridor)
 * - 5 Overload Zones maps: #02, #08, #13, #15, #18 (covers corridor/balanced/hub)
 * - 10 Classic maps: #01, #03, #05, #06, #09, #10, #12, #14, #16, #20
 */
const RAW_ARENA_BINDINGS: Record<number, RawArenaBinding> = {
  // Absorber Walls (5)
  4: {
    ruleId: 'absorber_walls',
    absorberWallIds: ['h_5_6', 'h_5_7', 'v_3_7', 'v_5_8', 'h_4_8', 'h_6_6', 'h_6_7'],
  },
  7: {
    ruleId: 'absorber_walls',
    absorberWallIds: ['v_4_7', 'v_4_6', 'v_5_7', 'v_3_8', 'v_5_6', 'h_4_5', 'v_2_7'],
  },
  11: {
    ruleId: 'absorber_walls',
    absorberWallIds: ['h_4_5', 'h_3_6', 'h_5_5', 'v_3_7', 'v_4_7', 'h_4_4', 'v_5_6'],
  },
  17: {
    ruleId: 'absorber_walls',
    absorberWallIds: ['h_5_6', 'h_5_7', 'v_3_7', 'v_4_6', 'v_4_8', 'v_3_8', 'v_5_6'],
  },
  19: {
    ruleId: 'absorber_walls',
    absorberWallIds: ['h_5_7', 'h_4_6', 'h_4_8', 'h_5_6', 'v_3_8', 'v_5_8', 'h_3_7'],
  },

  // Overload Zones (5)
  2: {
    ruleId: 'overload_zones',
    overloadCells: [
      { col: 5, row: 3 },
      { col: 7, row: 4 },
    ],
  },
  8: {
    ruleId: 'overload_zones',
    overloadCells: [
      { col: 5, row: 4 },
      { col: 7, row: 3 },
    ],
  },
  13: {
    ruleId: 'overload_zones',
    overloadCells: [
      { col: 5, row: 4 },
      { col: 8, row: 4 },
    ],
  },
  15: {
    ruleId: 'overload_zones',
    overloadCells: [
      { col: 6, row: 3 },
      { col: 8, row: 5 },
    ],
  },
  18: {
    ruleId: 'overload_zones',
    overloadCells: [
      { col: 5, row: 3 },
      { col: 7, row: 5 },
    ],
  },
};

export const ARENA_RULE_BY_MAZE_ID: Record<number, ArenaRuleConfig> = Object.fromEntries(
  MAZES.map((maze) => {
    const raw = RAW_ARENA_BINDINGS[maze.id];
    if (!raw || raw.ruleId === 'classic') {
      return [
        maze.id,
        {
          mazeId: maze.id,
          ruleId: 'classic' as ArenaRuleId,
          absorberWallIds: [],
          overloadZones: [],
        },
      ];
    }
    const overloadZones: OverloadZoneAnchor[] = (raw.overloadCells ?? []).map((cell, idx) => ({
      id: `oz_${maze.id}_${idx + 1}`,
      col: cell.col,
      row: cell.row,
      x: (cell.col + 0.5) * maze.cellSize,
      y: (cell.row + 0.5) * maze.cellSize,
      radius: cell.radius ?? OVERLOAD_ZONE_CONSTANTS.DEFAULT_RADIUS,
    }));
    return [
      maze.id,
      {
        mazeId: maze.id,
        ruleId: raw.ruleId,
        absorberWallIds: raw.absorberWallIds ?? [],
        overloadZones,
      },
    ];
  }),
);

export function getArenaRuleConfig(mazeId: number): ArenaRuleConfig {
  return (
    ARENA_RULE_BY_MAZE_ID[mazeId] ?? {
      mazeId,
      ruleId: 'classic',
      absorberWallIds: [],
      overloadZones: [],
    }
  );
}

export function buildArenaPreview(mazeId: number, announcedForRound: number): ArenaPreview {
  const maze = MAZE_BY_ID[mazeId] ?? MAZES[0];
  const cfg = getArenaRuleConfig(maze.id);
  const meta = ARENA_RULE_META[cfg.ruleId];
  return {
    mazeId: maze.id,
    mazeName: maze.name,
    terrainTag: maze.terrainTag,
    terrainLabel: maze.terrainLabel,
    ruleId: cfg.ruleId,
    ruleName: meta.name,
    ruleSummary: meta.summary,
    tacticalTip: meta.tacticalTip,
    absorberWallIds: [...cfg.absorberWallIds],
    overloadZones: cfg.overloadZones.map((z) => ({ ...z })),
    announcedForRound,
  };
}

import { MAZE_BY_ID, MAZES } from './mazes.js';
import type {
  ArenaPreview,
  ArenaRuleId,
  BoostPadAnchor,
  BoostPadDir,
  OverloadZoneAnchor,
  PortalPairAnchor,
} from './types.js';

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
  fragile_walls: {
    id: 'fragile_walls',
    name: '脆性墙战场',
    shortTag: '脆性墙',
    summary: '中路 4 段承重内墙呈裂纹结构：承受 3 次普通命中即坍塌开辟通道（火力9「破墙巨炮」1 击即破）',
    tacticalTip: '开局可借墙角周旋，中后期掩体瓦解后战场开阔；克制纯蹲点苟活与单口工兵阵地',
    accentColor: '#b45309',
  },
  one_way_portals: {
    id: 'one_way_portals',
    name: '单向传送门',
    shortTag: '传送门',
    summary: '设 1 组公开的单向折跃门（仅传送坦克，个人冷却 6s；出口被占用时暂停传送）',
    tacticalTip: '适合残血脱战、侧翼绕后与跨区抢补给；守阵地时需提防出口方向奇袭',
    accentColor: '#0891b2',
  },
  boost_pads: {
    id: 'boost_pads',
    name: '方向加速带',
    shortTag: '加速带',
    summary: '2 条单向走廊加速带：顺向通行获得封顶提速（重型慢车收益更明显），逆向轻微受阻',
    tacticalTip: '利于重甲与常规构筑快速转点抢占中路资源，也可在加速带出口提前架枪拦截',
    accentColor: '#059669',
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

export const FRAGILE_WALL_CONSTANTS = {
  MAX_HITS: 3,
} as const;

export const PORTAL_CONSTANTS = {
  RADIUS: 22,
  PERSONAL_COOLDOWN_SEC: 6.0,
  EXIT_BLOCK_RADIUS: 24,
  HOP_PATH_COST_CELLS: 1.6,
} as const;

export const BOOST_PAD_CONSTANTS = {
  FORWARD_ADD_SPEED: 55,
  FORWARD_FLOOR_SPEED: 195,
  FORWARD_CAP_SPEED: 235,
  REVERSE_SPEED_MULT: 0.85,
  LINGER_SEC: 0.35,
  FORWARD_EDGE_MULT: 0.68,
  REVERSE_EDGE_MULT: 1.15,
} as const;

export interface ArenaRuleConfig {
  mazeId: number;
  ruleId: ArenaRuleId;
  absorberWallIds: readonly string[];
  overloadZones: readonly OverloadZoneAnchor[];
  fragileWallIds: readonly string[];
  portals: readonly PortalPairAnchor[];
  boostPads: readonly BoostPadAnchor[];
}

interface RawArenaBinding {
  ruleId: ArenaRuleId;
  absorberWallIds?: string[];
  overloadCells?: Array<{ col: number; row: number; radius?: number }>;
  fragileWallIds?: string[];
  portals?: Array<{
    entry: { col: number; row: number };
    exit: { col: number; row: number };
    radius?: number;
  }>;
  boostPads?: Array<{
    cells: Array<{ col: number; row: number }>;
    dir: BoostPadDir;
  }>;
}

/**
 * Rebalanced 3 x 5 + 5 arena rule binding across the 20 deterministic mazes:
 * - 3 Absorber Walls maps:  #04, #11, #17 (balanced, ricochet, corridor)
 * - 3 Overload Zones maps:  #02, #08, #13 (corridor, balanced, hub)
 * - 3 Fragile Walls maps:   #07, #16, #19 (hub, hub, balanced)
 * - 3 One-Way Portals maps: #09, #15, #18 (hub, hub, hub)
 * - 3 Boost Pads maps:      #03, #05, #14 (corridor, corridor, corridor)
 * - 5 Classic maps (25%):   #01, #06, #10, #12, #20 (hub, hub, balanced, ricochet, hub)
 */
const RAW_ARENA_BINDINGS: Record<number, RawArenaBinding> = {
  // Absorber Walls (3)
  4: {
    ruleId: 'absorber_walls',
    absorberWallIds: ['h_5_6', 'h_5_7', 'v_3_7', 'v_5_8', 'h_4_8', 'h_6_6', 'h_6_7'],
  },
  11: {
    ruleId: 'absorber_walls',
    absorberWallIds: ['h_4_5', 'h_3_6', 'h_5_5', 'v_3_7', 'v_4_7', 'h_4_4', 'v_5_6'],
  },
  17: {
    ruleId: 'absorber_walls',
    absorberWallIds: ['h_5_6', 'h_5_7', 'v_3_7', 'v_4_6', 'v_4_8', 'v_3_8', 'v_5_6'],
  },

  // Overload Zones (3)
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

  // Fragile Walls (3) - 4 verified central load-bearing destructible walls each
  7: {
    ruleId: 'fragile_walls',
    fragileWallIds: ['v_4_7', 'v_4_6', 'v_5_7', 'v_3_8'],
  },
  16: {
    ruleId: 'fragile_walls',
    fragileWallIds: ['v_3_6', 'v_4_6', 'h_4_7', 'h_3_5'],
  },
  19: {
    ruleId: 'fragile_walls',
    fragileWallIds: ['h_5_7', 'h_4_6', 'h_4_8', 'h_5_6'],
  },

  // One-Way Portals (3) - 1 directed flank-to-opposite-quadrant pair each (all non-spawn interior cells)
  9: {
    ruleId: 'one_way_portals',
    portals: [{ entry: { col: 2, row: 5 }, exit: { col: 11, row: 2 } }],
  },
  15: {
    ruleId: 'one_way_portals',
    portals: [{ entry: { col: 2, row: 2 }, exit: { col: 12, row: 6 } }],
  },
  18: {
    ruleId: 'one_way_portals',
    portals: [{ entry: { col: 2, row: 6 }, exit: { col: 10, row: 2 } }],
  },

  // Boost Pads (3) - 2 verified open 2-cell opposite-direction corridors each
  3: {
    ruleId: 'boost_pads',
    boostPads: [
      { cells: [{ col: 3, row: 2 }, { col: 4, row: 2 }], dir: 'right' },
      { cells: [{ col: 5, row: 5 }, { col: 6, row: 5 }], dir: 'left' },
    ],
  },
  5: {
    ruleId: 'boost_pads',
    boostPads: [
      { cells: [{ col: 3, row: 1 }, { col: 4, row: 1 }], dir: 'right' },
      { cells: [{ col: 5, row: 6 }, { col: 6, row: 6 }], dir: 'left' },
    ],
  },
  14: {
    ruleId: 'boost_pads',
    boostPads: [
      { cells: [{ col: 3, row: 1 }, { col: 4, row: 1 }], dir: 'right' },
      { cells: [{ col: 4, row: 6 }, { col: 5, row: 6 }], dir: 'left' },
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
          fragileWallIds: [],
          portals: [],
          boostPads: [],
        },
      ];
    }
    const cs = maze.cellSize;
    const overloadZones: OverloadZoneAnchor[] = (raw.overloadCells ?? []).map((cell, idx) => ({
      id: `oz_${maze.id}_${idx + 1}`,
      col: cell.col,
      row: cell.row,
      x: (cell.col + 0.5) * cs,
      y: (cell.row + 0.5) * cs,
      radius: cell.radius ?? OVERLOAD_ZONE_CONSTANTS.DEFAULT_RADIUS,
    }));
    const portals: PortalPairAnchor[] = (raw.portals ?? []).map((p, idx) => ({
      id: `pt_${maze.id}_${idx + 1}`,
      entry: {
        col: p.entry.col,
        row: p.entry.row,
        x: (p.entry.col + 0.5) * cs,
        y: (p.entry.row + 0.5) * cs,
      },
      exit: {
        col: p.exit.col,
        row: p.exit.row,
        x: (p.exit.col + 0.5) * cs,
        y: (p.exit.row + 0.5) * cs,
      },
      radius: p.radius ?? PORTAL_CONSTANTS.RADIUS,
    }));
    const boostPads: BoostPadAnchor[] = (raw.boostPads ?? []).map((bp, idx) => {
      const minC = Math.min(...bp.cells.map((c) => c.col));
      const maxC = Math.max(...bp.cells.map((c) => c.col));
      const minR = Math.min(...bp.cells.map((c) => c.row));
      const maxR = Math.max(...bp.cells.map((c) => c.row));
      const pad = 6;
      return {
        id: `bp_${maze.id}_${idx + 1}`,
        cells: bp.cells.map((c) => ({ ...c })),
        dir: bp.dir,
        x: minC * cs + pad,
        y: minR * cs + pad,
        width: (maxC - minC + 1) * cs - pad * 2,
        height: (maxR - minR + 1) * cs - pad * 2,
      };
    });
    return [
      maze.id,
      {
        mazeId: maze.id,
        ruleId: raw.ruleId,
        absorberWallIds: raw.absorberWallIds ?? [],
        overloadZones,
        fragileWallIds: raw.fragileWallIds ?? [],
        portals,
        boostPads,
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
      fragileWallIds: [],
      portals: [],
      boostPads: [],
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
    ...(cfg.fragileWallIds.length > 0 ? { fragileWallIds: [...cfg.fragileWallIds] } : {}),
    ...(cfg.portals.length > 0
      ? {
          portals: cfg.portals.map((p) => ({
            ...p,
            entry: { ...p.entry },
            exit: { ...p.exit },
          })),
        }
      : {}),
    ...(cfg.boostPads.length > 0
      ? {
          boostPads: cfg.boostPads.map((bp) => ({
            ...bp,
            cells: bp.cells.map((c) => ({ ...c })),
          })),
        }
      : {}),
    announcedForRound,
  };
}

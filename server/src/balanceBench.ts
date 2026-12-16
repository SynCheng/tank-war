import assert from 'node:assert/strict';
import {
  AI_PERSONAS,
  type AiDifficulty,
  type ArenaRuleId,
  type Attributes,
  type BrainStrategy,
  computeBuildPointCost,
  DEFAULT_ATTRIBUTES,
  DEFAULT_STRATEGY,
  getArenaRuleConfig,
  MAZES,
  TANK_COLORS,
} from '@tank-war/shared';
import { BattleSimulation, type SimParticipant } from './engine/simulation.js';

interface BuildPreset {
  id: string;
  name: string;
  attributes: Attributes;
  strategy: BrainStrategy;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function withSeededRandom<T>(seed: number, fn: () => T): T {
  const orig = Math.random;
  Math.random = mulberry32(seed);
  try {
    return fn();
  } finally {
    Math.random = orig;
  }
}

const mk = (p: Partial<Attributes>): Attributes => ({ ...DEFAULT_ATTRIBUTES(), ...p });

function assertEqualBudget(label: string, builds: BuildPreset[], expectedBudget: number): void {
  for (const b of builds) {
    const cost = computeBuildPointCost(b.attributes);
    assert.equal(
      cost,
      expectedBudget,
      `[${label}] Build "${b.name}" costs ${cost} pts under tiered pricing, expected ${expectedBudget}`,
    );
  }
}

// 1. Same-Build 4-FFA Stance Mirror (12 pts: Armor 6 + Firepower 3 = 9 + 3 = 12)
const STANCE_MIRROR_12: BuildPreset[] = (['rush', 'kite', 'ricochet', 'stealth'] as const).map(
  (stance) => ({
    id: stance,
    name:
      stance === 'rush'
        ? '贴脸 (rush)'
        : stance === 'kite'
          ? '拉扯 (kite)'
          : stance === 'ricochet'
            ? '弹射 (ricochet)'
            : '苟活 (stealth)',
    attributes: mk({ armor: 6, firepower: 3 }),
    strategy: {
      ...DEFAULT_STRATEGY(),
      primaryGoal: 'balanced',
      engageStance: stance,
      targetPriority: 'nearest',
      lowHpReaction: 'survive',
    },
  }),
);

// 2. True 12-Point Opening Builds (tiered cost = 12 exactly!)
const EARLY_12_CAPTURE_BRAIN: BrainStrategy = {
  ...DEFAULT_STRATEGY(),
  primaryGoal: 'capture',
  engageStance: 'kite',
  targetPriority: 'capturing',
  lowHpReaction: 'survive',
};

const EARLY_12_BUILDS: BuildPreset[] = [
  {
    id: '4bronze_eng',
    name: '四铜通用(甲3机3火3工3)',
    attributes: mk({ armor: 3, mobility: 3, firepower: 3, engineering: 3 }),
    strategy: EARLY_12_CAPTURE_BRAIN,
  },
  {
    id: 'arm6_fp3',
    name: '重甲火力(甲6火3)',
    attributes: mk({ armor: 6, firepower: 3 }),
    strategy: EARLY_12_CAPTURE_BRAIN,
  },
  {
    id: 'eng6_arm3',
    name: '工兵重甲(工6甲3)',
    attributes: mk({ engineering: 6, armor: 3 }),
    strategy: EARLY_12_CAPTURE_BRAIN,
  },
  {
    id: 'mob6_arm3',
    name: '机动重甲(机6甲3)',
    attributes: mk({ mobility: 6, armor: 3 }),
    strategy: EARLY_12_CAPTURE_BRAIN,
  },
  {
    id: 'fp6_arm3',
    name: '高爆重甲(火6甲3)',
    attributes: mk({ firepower: 6, armor: 3 }),
    strategy: EARLY_12_CAPTURE_BRAIN,
  },
  {
    id: 'bal6_arm3',
    name: '弹道重甲(弹6甲3)',
    attributes: mk({ ballistics: 6, armor: 3 }),
    strategy: { ...EARLY_12_CAPTURE_BRAIN, engageStance: 'ricochet' },
  },
];

// 3. True 39-Point Late-Game Builds (18 + 9 + 9 + 3 = 39 tiered cost!)
const LATE_39_BUILDS: BuildPreset[] = [
  {
    id: 'fire_hof',
    name: '拆墙重炮(火9速6甲6机3)',
    attributes: mk({ firepower: 9, fireRate: 6, armor: 6, mobility: 3 }),
    strategy: AI_PERSONAS.aggressive_shooter.strategy,
  },
  {
    id: 'sniper_hof',
    name: '穿透狙击(控9火6甲6机3)',
    attributes: mk({ precision: 9, firepower: 6, armor: 6, mobility: 3 }),
    strategy: AI_PERSONAS.sniper_precision.strategy,
  },
  {
    id: 'emp_hof',
    name: '过载电磁(电9甲6速6战3)',
    attributes: mk({ emp: 9, armor: 6, fireRate: 6, tactics: 3 }),
    strategy: AI_PERSONAS.emp_controller.strategy,
  },
  {
    id: 'eng_hof',
    name: '哨戒工兵(工9甲6火6续3)',
    attributes: mk({ engineering: 9, armor: 6, firepower: 6, sustain: 3 }),
    strategy: AI_PERSONAS.turret_engineer.strategy,
  },
  {
    id: 'sus_hof',
    name: '浴血狂战(续9火6甲6速3)',
    attributes: mk({ sustain: 9, firepower: 6, armor: 6, fireRate: 3 }),
    strategy: AI_PERSONAS.vampire_brawler.strategy,
  },
  {
    id: 'ball_hof',
    name: '磁吸几何(弹9火6甲6机3)',
    attributes: mk({ ballistics: 9, firepower: 6, armor: 6, mobility: 3 }),
    strategy: AI_PERSONAS.ricochet_mage.strategy,
  },
];

interface BatchSummary {
  wins: Record<string, number>;
  top3: Record<string, number>;
  byRule: Record<ArenaRuleId, { games: number; wins: Record<string, number> }>;
  avgDuration: number;
  hazardDeaths: number;
}

function runBatch(
  label: string,
  builds: BuildPreset[],
  games: number,
  roundNum: number,
  aiDifficulty: AiDifficulty,
  seed: number,
): BatchSummary {
  const wins: Record<string, number> = {};
  const top3: Record<string, number> = {};
  const kills: Record<string, number> = {};
  const caps: Record<string, number> = {};
  const dmg: Record<string, number> = {};
  const byRule: Record<ArenaRuleId, { games: number; wins: Record<string, number> }> = {
    classic: { games: 0, wins: {} },
    absorber_walls: { games: 0, wins: {} },
    overload_zones: { games: 0, wins: {} },
    fragile_walls: { games: 0, wins: {} },
    one_way_portals: { games: 0, wins: {} },
    boost_pads: { games: 0, wins: {} },
    energy_canisters: { games: 0, wins: {} },
  };
  for (const b of builds) {
    wins[b.id] = 0;
    top3[b.id] = 0;
    kills[b.id] = 0;
    caps[b.id] = 0;
    dmg[b.id] = 0;
    byRule.classic.wins[b.id] = 0;
    byRule.absorber_walls.wins[b.id] = 0;
    byRule.overload_zones.wins[b.id] = 0;
    byRule.fragile_walls.wins[b.id] = 0;
    byRule.one_way_portals.wins[b.id] = 0;
    byRule.boost_pads.wins[b.id] = 0;
    byRule.energy_canisters.wins[b.id] = 0;
  }

  let totalDuration = 0;
  let hazardDeaths = 0;
  let timeouts = 0;

  withSeededRandom(seed, () => {
    const dt = 1 / 30;
    for (let g = 0; g < games; g++) {
      const maze = MAZES[g % MAZES.length];
      const ruleId = getArenaRuleConfig(maze.id).ruleId;
      byRule[ruleId].games++;

      // Rotate seat order deterministically each game to cancel spawn index bias
      const offset = g % builds.length;
      const participants: SimParticipant[] = builds.map((_, i) => {
        const b = builds[(i + offset) % builds.length];
        return {
          id: b.id,
          name: b.name,
          color: TANK_COLORS[i % TANK_COLORS.length],
          teamId: null,
          attributes: { ...b.attributes },
          strategy: { ...b.strategy },
          aiDifficulty,
        };
      });

      const sim = new BattleSimulation(roundNum, 'ffa', maze, participants);
      let ticks = 0;
      while (!sim.finished && ticks < 30 * 95) {
        sim.step(dt);
        sim.flushVfx();
        ticks++;
      }
      if (!sim.result) continue;
      totalDuration += sim.result.durationSec;
      if (sim.result.durationSec >= 89.9) timeouts++;

      const winnerId = sim.result.winnerOwnerKey;
      wins[winnerId] = (wins[winnerId] ?? 0) + 1;
      byRule[ruleId].wins[winnerId] = (byRule[ruleId].wins[winnerId] ?? 0) + 1;

      const elimOrder = sim.result.eliminationOrder;
      const rankOrder = [
        winnerId,
        ...builds
          .map((b) => b.id)
          .filter((id) => id !== winnerId)
          .sort((a, b) => elimOrder.indexOf(b) - elimOrder.indexOf(a)),
      ];
      for (let r = 0; r < Math.min(3, rankOrder.length); r++) {
        top3[rankOrder[r]]++;
      }

      for (const b of builds) {
        const st = sim.result.perPlayerStats[b.id];
        if (!st) continue;
        kills[b.id] += st.kills;
        caps[b.id] += st.captures;
        dmg[b.id] += st.damageDealt;
        if (st.deathCause === 'hazard') hazardDeaths++;
      }
    }
  });

  const avgDuration = totalDuration / Math.max(1, games);
  console.log(
    `\n=== ${label} (${games} 局 | AI=${aiDifficulty} | R${roundNum} | 均时 ${avgDuration.toFixed(1)}s | 超时 ${timeouts} | 过载致死 ${hazardDeaths}) ===`,
  );
  console.log(
    '流派/姿态'.padEnd(26) +
      '胜场'.padStart(6) +
      '胜率'.padStart(8) +
      '前三率'.padStart(8) +
      '场均杀'.padStart(8) +
      '场均卡'.padStart(8) +
      '场均伤'.padStart(8),
  );
  const sorted = [...builds].sort((a, b) => wins[b.id] - wins[a.id]);
  for (const b of sorted) {
    const wr = ((wins[b.id] / games) * 100).toFixed(1) + '%';
    const t3 = ((top3[b.id] / games) * 100).toFixed(1) + '%';
    console.log(
      b.name.padEnd(26) +
        String(wins[b.id]).padStart(6) +
        wr.padStart(8) +
        t3.padStart(8) +
        (kills[b.id] / games).toFixed(2).padStart(8) +
        (caps[b.id] / games).toFixed(2).padStart(8) +
        (dmg[b.id] / games).toFixed(0).padStart(8),
    );
  }

  return { wins, top3, byRule, avgDuration, hazardDeaths };
}

function printArenaMatrix(label: string, builds: BuildPreset[], summary: BatchSummary): void {
  console.log(`\n--- ${label} · 场地规则交叉胜率矩阵 (6类场地) ---`);
  console.log(
    '流派'.padEnd(22) +
      `经典(${summary.byRule.classic.games})`.padStart(10) +
      `吸弹墙(${summary.byRule.absorber_walls.games})`.padStart(11) +
      `过载区(${summary.byRule.overload_zones.games})`.padStart(11) +
      `脆性墙(${summary.byRule.fragile_walls.games})`.padStart(11) +
      `传送门(${summary.byRule.one_way_portals.games})`.padStart(11) +
      `加速带(${summary.byRule.boost_pads.games})`.padStart(11) +
      `能量罐(${summary.byRule.energy_canisters.games})`.padStart(11),
  );
  for (const b of builds) {
    const fmt = (rule: ArenaRuleId) => {
      const g = summary.byRule[rule].games;
      if (g === 0) return '-';
      return `${(((summary.byRule[rule].wins[b.id] ?? 0) / g) * 100).toFixed(1)}%`;
    };
    console.log(
      b.name.padEnd(22) +
        fmt('classic').padStart(10) +
        fmt('absorber_walls').padStart(11) +
        fmt('overload_zones').padStart(11) +
        fmt('fragile_walls').padStart(11) +
        fmt('one_way_portals').padStart(11) +
        fmt('boost_pads').padStart(11) +
        fmt('energy_canisters').padStart(11),
    );
  }
}

// Budget assertions under real tiered pricing
assertEqualBudget('StanceMirror12', STANCE_MIRROR_12, 12);
assertEqualBudget('Early12', EARLY_12_BUILDS, 12);
assertEqualBudget('Late39', LATE_39_BUILDS, 39);

const GAMES = Number(process.env.BENCH_GAMES || 240);
const SEED = Number(process.env.BENCH_SEED || 20261216);

runBatch('1. 同构筑四人 FFA 姿态对照 (甲6火3 = 12点)', STANCE_MIRROR_12, Math.max(240, GAMES), 2, 'all_star', SEED + 1);
const earlyRes = runBatch('2. 真实 12 点开局构筑对照 (统一打卡拉扯脑)', EARLY_12_BUILDS, GAMES, 1, 'all_star', SEED + 2);
printArenaMatrix('12点开局', EARLY_12_BUILDS, earlyRes);
const lateRes = runBatch('3. 真实 39 点后期流派对照 (各配本命大脑)', LATE_39_BUILDS, GAMES, 6, 'all_star', SEED + 3);
printArenaMatrix('39点后期', LATE_39_BUILDS, lateRes);

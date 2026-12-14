import {
  AI_PERSONAS,
  type Attributes,
  type BrainStrategy,
  DEFAULT_ATTRIBUTES,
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

const mk = (p: Partial<Attributes>): Attributes => ({ ...DEFAULT_ATTRIBUTES(), ...p });

const EARLY_BUILDS: BuildPreset[] = [
  {
    id: 'agg',
    name: '激进射手(6火3速3甲)',
    attributes: mk({ firepower: 6, fireRate: 3, armor: 3 }),
    strategy: AI_PERSONAS.aggressive_shooter.strategy,
  },
  {
    id: 'rat',
    name: '打卡老六(6战3机3电)',
    attributes: mk({ tactics: 6, mobility: 3, emp: 3 }),
    strategy: AI_PERSONAS.checkpoint_rat.strategy,
  },
  {
    id: 'jug',
    name: '重装续航(6甲3火3续)',
    attributes: mk({ armor: 6, firepower: 3, sustain: 3 }),
    strategy: AI_PERSONAS.heavy_juggernaut.strategy,
  },
  {
    id: 'ric',
    name: '几何弹射(6弹3甲3火)',
    attributes: mk({ ballistics: 6, armor: 3, firepower: 3 }),
    strategy: AI_PERSONAS.ricochet_mage.strategy,
  },
  {
    id: 'sniper',
    name: '火控狙击(6控3火3机)',
    attributes: mk({ precision: 6, firepower: 3, mobility: 3 }),
    strategy: AI_PERSONAS.sniper_precision.strategy,
  },
  {
    id: 'eng',
    name: '阵地工兵(6工3甲3电)',
    attributes: mk({ engineering: 6, armor: 3, emp: 3 }),
    strategy: AI_PERSONAS.turret_engineer.strategy,
  },
];

const LATE_BUILDS: BuildPreset[] = [
  {
    id: 'fire_hof',
    name: '拆墙重炮(9火6速6甲3机)',
    attributes: mk({ firepower: 9, fireRate: 6, mobility: 3, armor: 6 }),
    strategy: AI_PERSONAS.aggressive_shooter.strategy,
  },
  {
    id: 'sniper_hof',
    name: '穿透狙击(9控6火6甲3机)',
    attributes: mk({ precision: 9, firepower: 6, armor: 6, mobility: 3 }),
    strategy: AI_PERSONAS.sniper_precision.strategy,
  },
  {
    id: 'emp_hof',
    name: '过载电磁(9电6甲6速3战)',
    attributes: mk({ emp: 9, armor: 6, fireRate: 6, tactics: 3 }),
    strategy: AI_PERSONAS.emp_controller.strategy,
  },
  {
    id: 'eng_hof',
    name: '哨戒工兵(9工6甲6火3续)',
    attributes: mk({ engineering: 9, armor: 6, firepower: 6, sustain: 3 }),
    strategy: AI_PERSONAS.turret_engineer.strategy,
  },
  {
    id: 'sus_hof',
    name: '浴血狂战(9续6火6甲3速)',
    attributes: mk({ sustain: 9, firepower: 6, armor: 6, fireRate: 3 }),
    strategy: AI_PERSONAS.vampire_brawler.strategy,
  },
  {
    id: 'ball_hof',
    name: '磁吸几何(9弹6火6甲3机)',
    attributes: mk({ ballistics: 9, firepower: 6, armor: 6, mobility: 3 }),
    strategy: AI_PERSONAS.ricochet_mage.strategy,
  },
];

function runBatch(label: string, builds: BuildPreset[], rounds: number) {
  const durations: number[] = [];
  const wins: Record<string, number> = {};
  const kills: Record<string, number> = {};
  const caps: Record<string, number> = {};
  const dmg: Record<string, number> = {};
  const selfKills: Record<string, number> = {};

  let totalCaps = 0;
  let totalChests = 0;
  let totalWalls = 0;
  let totalSelfKills = 0;
  let goldenCount = 0;
  let poisonCount = 0;
  let timeoutCount = 0;

  for (const b of builds) {
    wins[b.id] = 0;
    kills[b.id] = 0;
    caps[b.id] = 0;
    dmg[b.id] = 0;
    selfKills[b.id] = 0;
  }

  for (let i = 0; i < rounds; i++) {
    const maze = MAZES[i % MAZES.length];
    const participants: SimParticipant[] = builds.map((b, idx) => ({
      id: b.id,
      name: b.name,
      color: TANK_COLORS[idx % TANK_COLORS.length],
      teamId: null,
      attributes: b.attributes,
      strategy: b.strategy,
    }));

    const sim = new BattleSimulation(2, 'ffa', maze, participants);
    const dt = 1 / 30;
    let sawGolden = false;
    let sawPoison = false;
    let ticks = 0;

    while (!sim.finished && ticks < 30 * 90) {
      sim.step(dt);
      const snap = sim.buildSnapshot();
      if (!sawGolden && snap.checkpoints.some((c) => c.kind === 'golden')) sawGolden = true;
      if (!sawPoison && snap.poison.active) sawPoison = true;
      sim.flushVfx();
      ticks++;
    }

    if (!sim.result) throw new Error(`Batch ${label} round ${i} failed to finish`);
    durations.push(sim.result.durationSec);
    if (sim.result.durationSec >= 79.9) timeoutCount++;
    if (sawGolden) goldenCount++;
    if (sawPoison) poisonCount++;

    wins[sim.result.winnerOwnerKey] = (wins[sim.result.winnerOwnerKey] ?? 0) + 1;
    for (const [id, st] of Object.entries(sim.result.perPlayerStats)) {
      kills[id] += st.kills;
      caps[id] += st.captures;
      dmg[id] += st.damageDealt;
      totalCaps += st.captures;
      totalChests += st.chests;
      totalWalls += st.wallsBroken;
      if (st.selfKilled) {
        selfKills[id]++;
        totalSelfKills++;
      }
    }
  }

  durations.sort((a, b) => a - b);
  const avg = durations.reduce((a, b) => a + b, 0) / durations.length;
  const p10 = durations[Math.floor(durations.length * 0.1)];
  const p50 = durations[Math.floor(durations.length * 0.5)];
  const p90 = durations[Math.floor(durations.length * 0.9)];

  console.log(`\n=== ${label} (${rounds} 局, 20张迷宫循环) ===`);
  console.log(
    `时长: avg=${avg.toFixed(1)}s | P10=${p10.toFixed(1)}s | P50=${p50.toFixed(1)}s | P90=${p90.toFixed(1)}s | 超时=${timeoutCount}`,
  );
  console.log(
    `事件: 场均打卡=${(totalCaps / rounds).toFixed(2)} | 宝箱开启率=${((totalChests / rounds) * 100).toFixed(0)}% | 黄金点率=${((goldenCount / rounds) * 100).toFixed(0)}% | 缩毒率=${((poisonCount / rounds) * 100).toFixed(0)}% | 场均拆墙=${(totalWalls / rounds).toFixed(2)} | 反弹自杀=${totalSelfKills}`,
  );
  console.log('各流派表现:');
  for (const b of builds) {
    const wr = ((wins[b.id] / rounds) * 100).toFixed(1).padStart(5);
    const avgK = (kills[b.id] / rounds).toFixed(2);
    const avgC = (caps[b.id] / rounds).toFixed(2);
    const avgD = Math.round(dmg[b.id] / rounds);
    console.log(
      `  ${b.name.padEnd(20)} | 胜率 ${wr}% | 均杀 ${avgK} | 均打卡 ${avgC} | 均伤 ${avgD} | 自杀 ${selfKills[b.id]}`,
    );
  }
}

runBatch('前期 12 点开局构筑 (10维)', EARLY_BUILDS, 80);
runBatch('中后期 24 点名人堂构筑 (10维)', LATE_BUILDS, 80);

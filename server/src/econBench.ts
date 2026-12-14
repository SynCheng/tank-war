import {
  AI_PERSONA_LIST,
  ATTR_KEYS,
  type Attributes,
  computeRoundHpLoss,
  computeRoundScore,
  computeStreakBonus,
  DEFAULT_ATTRIBUTES,
  GAME_CONSTANTS,
  getUnlockedBadges,
  MAZES,
  sumAttributes,
  TANK_COLORS,
} from '@tank-war/shared';
import { BattleSimulation, type SimParticipant } from './engine/simulation.js';

interface EconVariant {
  name: string;
  interestUnit: number;
  interestMax: number;
  maxHofLines: number | null; // null = unlimited
  tieredCost: boolean;
}

function calcCost(attrs: Attributes, tiered: boolean): number {
  if (!tiered) return sumAttributes(attrs);
  let total = 0;
  for (const k of ATTR_KEYS) {
    const v = attrs[k];
    for (let lvl = 1; lvl <= v; lvl++) {
      total += lvl <= 3 ? 1 : lvl <= 6 ? 2 : 3;
    }
  }
  return total;
}

function costToStep(cur: number, target: number, tiered: boolean): number {
  if (!tiered) return Math.max(0, target - cur);
  let c = 0;
  for (let lvl = cur + 1; lvl <= target; lvl++) {
    c += lvl <= 3 ? 1 : lvl <= 6 ? 2 : 3;
  }
  return c;
}

function countHofLines(attrs: Attributes): number {
  let n = 0;
  for (const k of ATTR_KEYS) if (attrs[k] >= 9) n++;
  return n;
}

function allocateWithRules(
  base: Attributes,
  totalPoints: number,
  weights: Record<(typeof ATTR_KEYS)[number], number>,
  reservePoints: number,
  variant: EconVariant,
  isOpening: boolean,
): Attributes {
  const attrs: Attributes = { ...base };
  let available = Math.max(0, totalPoints - calcCost(attrs, variant.tieredCost) - reservePoints);

  let bought = true;
  while (bought && available > 0) {
    bought = false;
    let bestKey: (typeof ATTR_KEYS)[number] | null = null;
    let bestTarget = 0;
    let bestCost = 0;
    let bestScore = -Infinity;

    for (const k of ATTR_KEYS) {
      const cur = attrs[k];
      if (cur >= 9) continue;
      const nextTh = cur < 3 ? 3 : cur < 6 ? 6 : 9;
      if (isOpening && nextTh >= 9) continue;
      if (
        nextTh >= 9 &&
        variant.maxHofLines !== null &&
        cur < 9 &&
        countHofLines(attrs) >= variant.maxHofLines
      ) {
        continue;
      }
      const c = costToStep(cur, nextTh, variant.tieredCost);
      if (c > available) continue;
      const w = weights[k] || 1;
      let score = w * 14 - c * 1.3 + Math.random() * 2.5;
      if (nextTh === 9 && w >= 4) score += 20;
      else if (nextTh === 6 && w >= 3) score += 11;
      else if (nextTh === 3 && w >= 2) score += 7;
      if (score > bestScore) {
        bestScore = score;
        bestKey = k;
        bestTarget = nextTh;
        bestCost = c;
      }
    }

    if (bestKey && bestCost > 0) {
      attrs[bestKey] = bestTarget;
      available -= bestCost;
      bought = true;
    }
  }

  // Spend leftover points smoothly on eligible lines
  while (available > 0) {
    let bestKey: (typeof ATTR_KEYS)[number] | null = null;
    let bestCost = 0;
    let bestScore = -Infinity;
    for (const k of ATTR_KEYS) {
      const cur = attrs[k];
      if (cur >= 10) continue;
      const next = cur + 1;
      if (
        next >= 9 &&
        cur < 9 &&
        variant.maxHofLines !== null &&
        countHofLines(attrs) >= variant.maxHofLines
      ) {
        continue;
      }
      const c = costToStep(cur, next, variant.tieredCost);
      if (c > available) continue;
      const score = (weights[k] || 0.5) * 8 + (next % 3 === 0 ? 10 : 0) + Math.random() * 2;
      if (score > bestScore) {
        bestScore = score;
        bestKey = k;
        bestCost = c;
      }
    }
    if (!bestKey) break;
    attrs[bestKey]++;
    available -= bestCost;
  }

  return attrs;
}

function runEconExperiment(variant: EconVariant, matches = 24) {
  let spendNowWins = 0;
  let saverWins = 0;
  let totalRounds = 0;
  let totalChampBadges = 0;
  let totalChampPoints = 0;
  let saverDeadFracSum = 0;
  let saverRoundCount = 0;
  let spenderDeadFracSum = 0;
  let spenderRoundCount = 0;
  const champBadgeSets: Array<Set<string>> = [];

  for (let m = 0; m < matches; m++) {
    // 6-player FFA: seats 0,2,4 spend immediately; seats 1,3,5 execute short-bank interest R2-R5
    const seats = Array.from({ length: 6 }, (_, i) => {
      const persona = AI_PERSONA_LIST[(m * 3 + i) % AI_PERSONA_LIST.length];
      return {
        id: `p${i}`,
        name: `P${i}`,
        color: TANK_COLORS[i],
        persona,
        isSaver: i % 2 === 1,
        hp: GAME_CONSTANTS.COMMANDER_START_HP as number,
        alive: true,
        points: GAME_CONSTANTS.OPENING_POINTS as number,
        attrs: DEFAULT_ATTRIBUTES(),
        winStreak: 0,
        lossStreak: 0,
      };
    });

    let round = 0;
    let champion = seats[0];
    while (round < 22) {
      const aliveSeats = seats.filter((s) => s.alive);
      if (aliveSeats.length <= 1) {
        champion = aliveSeats[0] ?? champion;
        break;
      }
      round++;

      const lockedInterest = new Map<string, number>();
      for (const s of aliveSeats) {
        const unspentNow = Math.max(0, s.points - calcCost(s.attrs, variant.tieredCost));
        let reserve = 0;
        if (s.isSaver && round >= 2 && round <= 5 && s.hp >= 48) {
          const maxBank = variant.interestUnit * variant.interestMax;
          const targetBank = Math.min(maxBank, variant.interestUnit * Math.min(variant.interestMax, round - 1));
          reserve = Math.min(targetBank, Math.floor(unspentNow / variant.interestUnit) * variant.interestUnit);
        }
        s.attrs = allocateWithRules(s.attrs, s.points, s.persona.weights, reserve, variant, round === 1);
        const unspentAfter = Math.max(0, s.points - calcCost(s.attrs, variant.tieredCost));
        const intPts = Math.min(variant.interestMax, Math.floor(unspentAfter / variant.interestUnit));
        lockedInterest.set(s.id, intPts);
      }

      const maze = MAZES[(m * 7 + round) % MAZES.length];
      const participants: SimParticipant[] = aliveSeats.map((s) => ({
        id: s.id,
        name: s.name,
        color: s.color,
        teamId: null,
        attributes: s.attrs,
        strategy: s.persona.strategy,
        aiDifficulty: 'pro',
      }));

      const sim = new BattleSimulation(round, 'ffa', maze, participants);
      const dt = 1 / 30;
      let ticks = 0;
      while (!sim.finished && ticks < 30 * 80) {
        sim.step(dt);
        sim.flushVfx();
        ticks++;
      }
      const res = sim.result!;
      const dur = Math.max(1, res.durationSec);

      const ranked = Array.from(new Set([res.winnerOwnerKey, ...[...res.eliminationOrder].reverse()]));
      const winCutoff = Math.max(1, Math.floor(ranked.length / 2));

      // MVP / SVP
      const cands = aliveSeats.map((s) => {
        const st = res.perPlayerStats[s.id];
        const rank = ranked.indexOf(s.id) + 1;
        return {
          s,
          rank,
          score: computeRoundScore(st.kills, st.assists, st.capturePoints),
          dmg: st.damageDealt,
        };
      });
      const mvp = cands.filter((c) => c.rank === 1).sort((a, b) => b.score - a.score || b.dmg - a.dmg)[0];
      const svp = cands.filter((c) => c.rank > 1).sort((a, b) => b.score - a.score || b.dmg - a.dmg)[0];

      for (const s of aliveSeats) {
        const st = res.perPlayerStats[s.id];
        const rank = ranked.indexOf(s.id) + 1;
        const deadWait = st.aliveAtEnd ? 0 : Math.max(0, 1 - (sim.getDeathRecapFor(s.id)?.eliminatedAtSec ?? dur) / dur);
        if (s.isSaver) {
          saverDeadFracSum += deadWait;
          saverRoundCount++;
        } else {
          spenderDeadFracSum += deadWait;
          spenderRoundCount++;
        }

        const hpLost = computeRoundHpLoss(round, rank);
        s.hp = Math.max(0, s.hp - hpLost);
        if (s.hp <= 0) s.alive = false;

        if (rank <= winCutoff) {
          s.winStreak++;
          s.lossStreak = 0;
        } else {
          s.lossStreak++;
          s.winStreak = 0;
        }
        const streakBonus = computeStreakBonus(rank <= winCutoff ? s.winStreak : s.lossStreak);
        const awardPts = mvp?.s.id === s.id ? 2 : svp?.s.id === s.id ? 1 : 0;
        s.points +=
          GAME_CONSTANTS.BASE_ROUND_POINTS +
          (lockedInterest.get(s.id) ?? 0) +
          streakBonus +
          st.capturePoints +
          st.kills +
          awardPts;
      }

      const remaining = seats.filter((s) => s.alive);
      if (remaining.length <= 1) {
        champion = remaining[0] ?? seats.find((x) => x.id === ranked[0])!;
        break;
      }
    }

    totalRounds += round;
    if (champion.isSaver) saverWins++;
    else spendNowWins++;
    const badges = getUnlockedBadges(champion.attrs);
    totalChampBadges += badges.length;
    totalChampPoints += champion.points;
    champBadgeSets.push(new Set(badges));
  }

  // Compute pairwise Jaccard overlap of champion badge sets (lower = better build identity diversity)
  let jaccardSum = 0;
  let pairs = 0;
  for (let i = 0; i < champBadgeSets.length; i++) {
    for (let j = i + 1; j < champBadgeSets.length; j++) {
      const a = champBadgeSets[i];
      const b = champBadgeSets[j];
      let inter = 0;
      for (const x of a) if (b.has(x)) inter++;
      const uni = a.size + b.size - inter;
      jaccardSum += uni > 0 ? inter / uni : 0;
      pairs++;
    }
  }
  const avgOverlap = pairs > 0 ? (jaccardSum / pairs) * 100 : 0;

  console.log(
    `${variant.name.padEnd(36)} | 均轮 ${(totalRounds / matches).toFixed(1)} | 存息胜 ${String(saverWins).padStart(2)}/${matches} | 花光胜 ${String(spendNowWins).padStart(2)}/${matches} | 存息死等 ${((saverDeadFracSum / Math.max(1, saverRoundCount)) * 100).toFixed(1)}% vs 花光 ${((spenderDeadFracSum / Math.max(1, spenderRoundCount)) * 100).toFixed(1)}% | 冠军均章 ${(totalChampBadges / matches).toFixed(1)}/30 | 重合度 ${avgOverlap.toFixed(0)}% | 冠军均点 ${(totalChampPoints / matches).toFixed(0)}`,
  );
}

console.log('=== Tank War 阶段 5 经济 & 构筑上限仿真对照 (6人FFA × 24整场) ===');
const VARIANTS: EconVariant[] = [
  { name: 'Baseline (1/10 cap+5, 无上限)', interestUnit: 10, interestMax: 5, maxHofLines: null, tieredCost: false },
  { name: 'E1 (1/6 cap+3=18, 无上限)', interestUnit: 6, interestMax: 3, maxHofLines: null, tieredCost: false },
  { name: 'E2 (1/6 cap+4=24, 无上限)', interestUnit: 6, interestMax: 4, maxHofLines: null, tieredCost: false },
  { name: 'E3 (1/8 cap+3=24, 无上限)', interestUnit: 8, interestMax: 3, maxHofLines: null, tieredCost: false },
  { name: 'E1+B1 (1/6 cap+3 + 限2紫章)', interestUnit: 6, interestMax: 3, maxHofLines: 2, tieredCost: false },
  { name: 'E2+B1 (1/6 cap+4 + 限2紫章)', interestUnit: 6, interestMax: 4, maxHofLines: 2, tieredCost: false },
  { name: 'E1+B2 (1/6 cap+3 + 1/2/3递涨)', interestUnit: 6, interestMax: 3, maxHofLines: null, tieredCost: true },
];

for (const v of VARIANTS) {
  runEconExperiment(v, 24);
}

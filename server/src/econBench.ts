import {
  AI_PERSONA_LIST,
  type AiDifficulty,
  computeBuildPointCost,
  countHofLines,
  type GamePace,
  PACE_PRESETS,
  type RoomStatePayload,
} from '@tank-war/shared';
import { RoomManager, type BalanceTrial } from './roomManager.js';

const trials: Record<string, BalanceTrial> = {
  control: {}, mvp: { mvpPoints: 1 }, streak: { maxWinBonus: 1 },
  ballistics: { ricochetBonus: 0.35 }, rush: { rushRetreatHp: 1.01 },
  emp: { pulseCooldown: 6 }, armor: { regenPerSec: 4 },
  turret: { turretDamage: 10 }, brain: { uniformBrain: true },
};
const trialName = process.env.ECON_TRIAL;
const trial = trialName ? trials[trialName] : undefined;
if (trialName && !Object.hasOwn(trials, trialName)) throw new Error('Unknown ECON_TRIAL');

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

/**
 * Full-match Economy, Comeback & Pace Benchmark powered by the REAL RoomManager
 * (real 3x5+5 arena draw + tactical pickups + round tactical modules + tiered cost + 6/+1 cap 3 interest + max-2 HoF).
 */
function runRealRoomManagerBench(
  matches: number,
  aiDifficulty: AiDifficulty,
  pace: GamePace,
  baseSeed: number,
) {
  let totalRounds = 0;
  let totalBattleSec = 0;
  let finishedMatches = 0;

  const checkRound = pace === 'turbo' ? 4 : 6;
  let ckValid = 0;
  let ckSpreadSum = 0;
  let ckLeaderChampion = 0;
  let soloLeaders = 0;
  let soloWins = 0;
  let ckBottom2Champion = 0;
  let ckUnderdogAttempts = 0;
  let ckUnderdogRoundWins = 0;

  let duelGap12Total = 0;
  let duelGap12UnderdogWins = 0;

  let pickupTotal = 0;
  let pickupLeaderWins = 0;

  let hofReachedPlayers = 0;
  let totalPlayerSlots = 0;

  const personaWins: Record<string, number> = {};
  const personaApps: Record<string, number> = {};

  const origRand = Math.random;
  try {
    for (let run = 0; run < matches; run++) {
      const m = trial ? Math.floor(run / 2) : run;
      Math.random = mulberry32(baseSeed + m * 7919);

      const rm = new RoomManager(
        {
          sendRoomState: () => {},
          sendBattleSnapshot: () => {},
          sendBattlePrivate: () => {},
          sendError: () => {},
        },
        { launchAnimMs: 0, trial: trial && { ...trial, swapSpawns: run % 2 === 1 } },
      );

      const created = rm.createRoom('bench_host', 'BotHost');
      if (!created) continue;
      rm.updateConfig('bench_host', { aiDifficulty, mode: 'ffa', pace });

      const hostPersona = AI_PERSONA_LIST[m % AI_PERSONA_LIST.length];
      for (let i = 1; i < 6; i++) {
        const persona = AI_PERSONA_LIST[(m + i) % AI_PERSONA_LIST.length];
        rm.addBot('bench_host', persona.id);
      }

      const internal = rm as unknown as {
        rooms: Map<
          string,
          {
            phase: string;
            round: number;
            pendingMatchOver: boolean;
            champion?: RoomStatePayload['champion'];
            sim: {
              finished: boolean;
              step: (dt: number) => void;
              flushVfx: () => void;
              result: {
                durationSec: number;
                winnerOwnerKey: string;
                tacticalPickupCollectorId?: string;
              } | null;
            } | null;
            phaseTimer: ReturnType<typeof setTimeout> | null;
            earlyAdvanceTimer: ReturnType<typeof setTimeout> | null;
            simInterval: ReturnType<typeof setInterval> | null;
            idleTimer: ReturnType<typeof setTimeout> | null;
            players: Array<{
              id: string;
              isBot: boolean;
              botPersona?: string;
              totalPointsEarned: number;
              attributes: Record<string, number>;
              aliveInMatch: boolean;
            }>;
          }
        >;
        enterBattlePhase: (room: unknown) => void;
        finishBattle: (room: unknown) => void;
        advanceFromRoundEnd: (room: unknown) => void;
        destroyRoom: (room: unknown) => void;
      };

      const room = internal.rooms.get(created.roomCode)!;
      rm.startMatch('bench_host');
      const hostP = room.players.find((p) => p.id === created.playerId)!;
      hostP.isBot = true;
      hostP.botPersona = hostPersona.id;
      (rm as unknown as { runBotPrep: (r: unknown, p: unknown) => void }).runBotPrep(room, hostP);

      for (const p of room.players) {
        if (p.botPersona) {
          personaApps[p.botPersona] = (personaApps[p.botPersona] ?? 0) + 1;
        }
      }

      let ckLeaderIds: string[] = [];
      let ckBottom2Ids: string[] = [];

      let guard = 0;
      const dt = 1 / 30;
      while (room.phase !== 'match_end' && guard < 30) {
        guard++;
        if (room.phaseTimer) {
          clearTimeout(room.phaseTimer);
          room.phaseTimer = null;
        }
        if (room.earlyAdvanceTimer) {
          clearTimeout(room.earlyAdvanceTimer);
          room.earlyAdvanceTimer = null;
        }

        if (room.phase === 'prep') {
          const alive = room.players.filter((p) => p.aliveInMatch);
          let ckUnderdogIds: Set<string> | null = null;

          // Track leader before battle for pickup monopoly measurement
          const maxPtsBefore = Math.max(...alive.map((p) => p.totalPointsEarned));
          const leaderSetBefore = new Set(
            alive.filter((p) => p.totalPointsEarned === maxPtsBefore).map((p) => p.id),
          );

          // Track 2-player duel >= 12pt spent gap
          let duelUnderdogId: string | null = null;
          if (alive.length === 2) {
            const c0 = computeBuildPointCost(alive[0].attributes as never);
            const c1 = computeBuildPointCost(alive[1].attributes as never);
            if (Math.abs(c0 - c1) >= 12) {
              duelGap12Total++;
              duelUnderdogId = c0 < c1 ? alive[0].id : alive[1].id;
            }
          }

          if (room.round === checkRound) {
            if (alive.length >= 3) {
              ckValid++;
              const sortedByPts = [...alive].sort((a, b) => b.totalPointsEarned - a.totalPointsEarned);
              ckSpreadSum +=
                sortedByPts[0].totalPointsEarned - sortedByPts[sortedByPts.length - 1].totalPointsEarned;
              const topPts = sortedByPts[0].totalPointsEarned;
              ckLeaderIds = sortedByPts.filter((p) => p.totalPointsEarned === topPts).map((p) => p.id);
              ckBottom2Ids = sortedByPts.slice(-2).map((p) => p.id);

              const maxSpent = Math.max(
                ...alive.map((p) => computeBuildPointCost(p.attributes as never)),
              );
              ckUnderdogIds = new Set(
                alive
                  .filter((p) => maxSpent - computeBuildPointCost(p.attributes as never) >= 6)
                  .map((p) => p.id),
              );
              ckUnderdogAttempts += ckUnderdogIds.size;
            }
          }

          internal.enterBattlePhase(room);
          if (room.simInterval) {
            clearInterval(room.simInterval);
            room.simInterval = null;
          }
          if (room.sim) {
            let ticks = 0;
            while (!room.sim.finished && ticks < 30 * 95) {
              room.sim.step(dt);
              room.sim.flushVfx();
              ticks++;
            }
            if (room.sim.result) {
              totalBattleSec += room.sim.result.durationSec;
              if (ckUnderdogIds && ckUnderdogIds.has(room.sim.result.winnerOwnerKey)) {
                ckUnderdogRoundWins++;
              }
              if (duelUnderdogId && room.sim.result.winnerOwnerKey === duelUnderdogId) {
                duelGap12UnderdogWins++;
              }
              if (room.sim.result.tacticalPickupCollectorId) {
                pickupTotal++;
                if (leaderSetBefore.has(room.sim.result.tacticalPickupCollectorId)) {
                  pickupLeaderWins++;
                }
              }
            }
            internal.finishBattle(room);
          }
        }
        if (room.phase === 'round_end') {
          if (room.phaseTimer) {
            clearTimeout(room.phaseTimer);
            room.phaseTimer = null;
          }
          internal.advanceFromRoundEnd(room);
        }
      }

      if (room.phase === 'match_end' && room.champion) {
        finishedMatches++;
        totalRounds += room.round;
        const champId = room.champion.id;
        const champPlayer = room.players.find((p) => p.id === champId);
        if (champPlayer?.botPersona) {
          personaWins[champPlayer.botPersona] = (personaWins[champPlayer.botPersona] ?? 0) + 1;
        }
        if (ckLeaderIds.length === 1) {
          soloLeaders++;
          if (ckLeaderIds[0] === champId) soloWins++;
        }
        if (ckLeaderIds.includes(champId)) ckLeaderChampion++;
        if (ckBottom2Ids.includes(champId)) ckBottom2Champion++;
        for (const p of room.players) {
          totalPlayerSlots++;
          if (countHofLines(p.attributes as never) >= 1) hofReachedPlayers++;
        }
      }

      internal.destroyRoom(room);
    }
  } finally {
    Math.random = origRand;
  }

  if (finishedMatches !== matches) {
    throw new Error(
      `[econBench] Expected ${matches}/${matches} completed matches for pace=${pace}, got ${finishedMatches}/${matches}`,
    );
  }

  const preset = PACE_PRESETS[pace];
  const avgRounds = totalRounds / Math.max(1, finishedMatches);
  const avgBattle = totalBattleSec / Math.max(1, totalRounds);
  const estPrepAndSummary =
    preset.r1PrepSec + Math.max(0, avgRounds - 1) * preset.defaultPrepSec + avgRounds * (preset.roundEndSec + 2.8);
  const estTotalMin = (avgRounds * avgBattle + estPrepAndSummary) / 60;

  if (trial) {
    console.log(JSON.stringify({ trial: trialName, pace, matches, soloLeaders, soloWins,
      ties: ckValid - soloLeaders, tiedWins: ckLeaderChampion - soloWins,
      ckBottom2Champion, avgRounds, estTotalMin, hofReachedPlayers, totalPlayerSlots, personaWins, personaApps }));
    return;
  }
  console.log(
    `\n=== 真实 RoomManager 完整大局基准 [${preset.name} ${preset.shortTag}] (${finishedMatches}/${matches} 场 | 6人FFA | AI=${aiDifficulty}) ===`,
  );
  console.log(
    `平均回合数: ${avgRounds.toFixed(2)} | 平均单轮战斗: ${avgBattle.toFixed(1)}s | 估算满时整场: ${estTotalMin.toFixed(1)} min`,
  );
  console.log(
    `末局紫章触达率(>=1紫章): ${hofReachedPlayers}/${totalPlayerSlots} (${((hofReachedPlayers / Math.max(1, totalPlayerSlots)) * 100).toFixed(1)}%)`,
  );
  if (ckValid > 0) {
    console.log(`R${checkRound} 平均总点数极差: ${(ckSpreadSum / ckValid).toFixed(2)} 点`);
    console.log(
      `R${checkRound} 经济领先者夺冠率: ${ckLeaderChampion}/${ckValid} (${((ckLeaderChampion / ckValid) * 100).toFixed(1)}%)`,
    );
    console.log(
      `R${checkRound} 经济末两位夺冠率: ${ckBottom2Champion}/${ckValid} (${((ckBottom2Champion / ckValid) * 100).toFixed(1)}%)`,
    );
  }
  if (ckUnderdogAttempts > 0) {
    console.log(
      `R${checkRound} 低投入方(落后>=6点)当轮胜率: ${ckUnderdogRoundWins}/${ckUnderdogAttempts} (${((ckUnderdogRoundWins / ckUnderdogAttempts) * 100).toFixed(1)}%)`,
    );
  }
  if (duelGap12Total > 0) {
    console.log(
      `双人决战投入差>=12点弱方胜率: ${duelGap12UnderdogWins}/${duelGap12Total} (${((duelGap12UnderdogWins / duelGap12Total) * 100).toFixed(1)}%)`,
    );
  }
  if (pickupTotal > 0) {
    console.log(
      `战术补给箱被经济领跑者夺取占比: ${pickupLeaderWins}/${pickupTotal} (${((pickupLeaderWins / pickupTotal) * 100).toFixed(1)}%)`,
    );
  }

  console.log('人设夺冠分布 (前5):');
  const sorted = Object.keys(personaApps).sort(
    (a, b) => (personaWins[b] ?? 0) / personaApps[b] - (personaWins[a] ?? 0) / personaApps[a],
  );
  for (const pid of sorted.slice(0, 5)) {
    const w = personaWins[pid] ?? 0;
    const apps = personaApps[pid];
    console.log(
      `  ${pid.padEnd(22)} ${String(w).padStart(3)}/${String(apps).padStart(3)} (${((w / apps) * 100).toFixed(1)}%)`,
    );
  }
}

const MATCHES = Number(process.env.ECON_MATCHES || (trial ? 200 : 36));
const SEED = Number(process.env.ECON_SEED || 20261216);
if (!Number.isInteger(MATCHES) || MATCHES <= 0 || (trial && MATCHES % 2 !== 0)) throw new Error('Invalid match count');
runRealRoomManagerBench(MATCHES, 'high', 'classic', SEED);
runRealRoomManagerBench(MATCHES, 'high', 'turbo', SEED + 50000);

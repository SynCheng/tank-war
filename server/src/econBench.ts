import {
  AI_PERSONA_LIST,
  type AiDifficulty,
  computeBuildPointCost,
  type RoomStatePayload,
} from '@tank-war/shared';
import { RoomManager } from './roomManager.js';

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
 * Full-match Economy & Comeback Benchmark powered by the REAL RoomManager
 * (real arena draw + anti-repeat + tiered cost + 6/+1 cap 3 interest + max-2 HoF + All-Star micro).
 */
function runRealRoomManagerBench(matches: number, aiDifficulty: AiDifficulty, baseSeed: number) {
  let totalRounds = 0;
  let totalBattleSec = 0;
  let finishedMatches = 0;

  let r6Valid = 0;
  let r6SpreadSum = 0;
  let r6LeaderChampion = 0;
  let r6Bottom2Champion = 0;
  let r6UnderdogAttempts = 0;
  let r6UnderdogRoundWins = 0;

  const personaWins: Record<string, number> = {};
  const personaApps: Record<string, number> = {};

  const origRand = Math.random;
  try {
    for (let m = 0; m < matches; m++) {
      Math.random = mulberry32(baseSeed + m * 7919);

      const rm = new RoomManager({
        sendRoomState: () => {},
        sendBattleSnapshot: () => {},
        sendError: () => {},
      });

      const created = rm.createRoom('bench_host', 'BotHost');
      if (!created) continue;
      rm.updateConfig('bench_host', { aiDifficulty, mode: 'ffa' });

      // Add 5 bots + convert bench_host into 6th bot persona right before startMatch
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
              result: { durationSec: number; winnerOwnerKey: string } | null;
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
      // Convert bench_host into a real bot with hostPersona and run its R1 prep
      const hostP = room.players.find((p) => p.id === created.playerId)!;
      hostP.isBot = true;
      hostP.botPersona = hostPersona.id;
      (rm as unknown as { runBotPrep: (r: unknown, p: unknown) => void }).runBotPrep(room, hostP);

      for (const p of room.players) {
        if (p.botPersona) {
          personaApps[p.botPersona] = (personaApps[p.botPersona] ?? 0) + 1;
        }
      }

      let r6LeaderIds: string[] = [];
      let r6Bottom2Ids: string[] = [];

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
          let r6UnderdogIds: Set<string> | null = null;
          if (room.round === 6) {
            const alive = room.players.filter((p) => p.aliveInMatch);
            if (alive.length >= 3) {
              r6Valid++;
              const sortedPts = [...alive].sort((a, b) => b.totalPointsEarned - a.totalPointsEarned);
              const maxPts = sortedPts[0].totalPointsEarned;
              const minPts = sortedPts[sortedPts.length - 1].totalPointsEarned;
              r6SpreadSum += maxPts - minPts;
              r6LeaderIds = sortedPts
                .filter((p) => p.totalPointsEarned === maxPts)
                .map((p) => p.id);
              r6Bottom2Ids = sortedPts.slice(-2).map((p) => p.id);

              const maxSpent = Math.max(
                ...alive.map((p) => computeBuildPointCost(p.attributes as never)),
              );
              r6UnderdogIds = new Set(
                alive
                  .filter((p) => maxSpent - computeBuildPointCost(p.attributes as never) >= 6)
                  .map((p) => p.id),
              );
              r6UnderdogAttempts += r6UnderdogIds.size;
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
              if (r6UnderdogIds && r6UnderdogIds.has(room.sim.result.winnerOwnerKey)) {
                r6UnderdogRoundWins++;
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
        if (r6LeaderIds.includes(champId)) r6LeaderChampion++;
        if (r6Bottom2Ids.includes(champId)) r6Bottom2Champion++;
      }

      internal.destroyRoom(room);
    }
  } finally {
    Math.random = origRand;
  }

  console.log(`\n=== 真实 RoomManager 完整大局基准 (${finishedMatches}/${matches} 场 | 6人FFA | AI=${aiDifficulty}) ===`);
  console.log(`平均每场回合数: ${(totalRounds / Math.max(1, finishedMatches)).toFixed(2)}`);
  console.log(`平均每轮战斗时长: ${(totalBattleSec / Math.max(1, totalRounds)).toFixed(1)}s`);
  if (r6Valid > 0) {
    console.log(`R6 平均总点数极差: ${(r6SpreadSum / r6Valid).toFixed(2)} 点`);
    console.log(
      `R6 经济领先者夺冠率: ${r6LeaderChampion}/${r6Valid} (${((r6LeaderChampion / r6Valid) * 100).toFixed(1)}%)`,
    );
    console.log(
      `R6 经济末两位夺冠率: ${r6Bottom2Champion}/${r6Valid} (${((r6Bottom2Champion / r6Valid) * 100).toFixed(1)}%)`,
    );
  }
  if (r6UnderdogAttempts > 0) {
    console.log(
      `R6 低投入方(落后>=6点)当轮胜率: ${r6UnderdogRoundWins}/${r6UnderdogAttempts} (${((r6UnderdogRoundWins / r6UnderdogAttempts) * 100).toFixed(1)}%)`,
    );
  }

  console.log('\n人设夺冠分布:');
  const sorted = Object.keys(personaApps).sort(
    (a, b) => (personaWins[b] ?? 0) / personaApps[b] - (personaWins[a] ?? 0) / personaApps[a],
  );
  for (const pid of sorted) {
    const w = personaWins[pid] ?? 0;
    const apps = personaApps[pid];
    console.log(
      `  ${pid.padEnd(22)} ${String(w).padStart(3)}/${String(apps).padStart(3)} (${((w / apps) * 100).toFixed(1)}%)`,
    );
  }
}

const MATCHES = Number(process.env.ECON_MATCHES || 48);
const SEED = Number(process.env.ECON_SEED || 20261216);
runRealRoomManagerBench(MATCHES, 'all_star', SEED);

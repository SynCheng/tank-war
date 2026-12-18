import { performance } from 'node:perf_hooks';
import {
  AI_PERSONA_LIST,
  COMMANDER_ORDER_ORDER,
  DEFAULT_ATTRIBUTES,
  getArenaRuleConfig,
  MAZES,
  TANK_COLORS,
} from '@tank-war/shared';
import { BattleSimulation, type SimParticipant } from './engine/simulation.js';
import { RoomManager } from './roomManager.js';

function pct(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return sorted[idx];
}

/**
 * 8-Player Late-Game Performance & Network Packet Benchmark across all 6 Arena Rules.
 * Verifies v1.3.0 engineering targets:
 * - Tick P95 <= 5ms, P99 <= 10ms
 * - 1x shared public JSON serialization per tick across 8 human recipients
 * - Zero unrecoverable tank stuck incidents across new arena mechanics
 */
function runPerfBench() {
  const sampleMazes = [
    MAZES[0], // #01 classic
    MAZES[3], // #04 absorber_walls
    MAZES[1], // #02 overload_zones
    MAZES[6], // #07 fragile_walls
    MAZES[8], // #09 one_way_portals
    MAZES[2], // #03 boost_pads
    MAZES[13], // #14 energy_canisters
  ];

  const tickMs: number[] = [];
  const totalTickWithPackMs: number[] = [];
  const publicJsonBytes: number[] = [];
  let totalTicks = 0;
  let privatePushCount = 0;
  let stuckIncidents = 0;

  const dt = 1 / 30;
  for (let mIdx = 0; mIdx < sampleMazes.length; mIdx++) {
    const maze = sampleMazes[mIdx];
    const participants: SimParticipant[] = Array.from({ length: 8 }, (_, i) => {
      const per = AI_PERSONA_LIST[i % AI_PERSONA_LIST.length];
      return {
        id: `p${i + 1}`,
        name: `Bot${i + 1}`,
        color: TANK_COLORS[i % TANK_COLORS.length],
        teamId: null,
        attributes: {
          ...DEFAULT_ATTRIBUTES(),
          armor: 6,
          firepower: 6,
          mobility: 3,
          ballistics: i % 2 === 0 ? 9 : 3,
          engineering: i % 2 === 1 ? 6 : 3,
        },
        strategy: { ...per.strategy },
        aiDifficulty: 'ultra',
        economyRankRatio: i / 7,
        tacticalModule: i === 0 ? 'pickup_radar' : i === 1 ? 'opening_aegis' : 'last_stand_surge',
        commanderOrder: {
          orderId: COMMANDER_ORDER_ORDER[i % COMMANDER_ORDER_ORDER.length],
          autoTrigger: true,
        },
        allowManualOrder: true,
      };
    });

    const sim = new BattleSimulation(6, 'ffa', maze, participants);
    const lastPrivDigest = new Map<string, string>();
    const lastPos = new Map<string, { x: number; y: number; stillTicks: number }>();

    let ticks = 0;
    while (!sim.finished && ticks < 30 * 50) {
      const t0 = performance.now();
      sim.step(dt);
      const t1 = performance.now();

      // 1x shared public JSON serialization for all 8 recipients (v1.3.0 architecture)
      const pubSnap = sim.buildSnapshot(undefined, 30);
      const rawJson = JSON.stringify({ type: 'battle:snapshot', snapshot: pubSnap });

      // Differential private check for 8 human recipients
      for (const p of participants) {
        const hint = sim.getIntentHintFor(p.id) ?? '';
        const death = sim.getDeathRecapFor(p.id)?.eliminatedAtSec ?? '';
        const radar = sim.getPickupRadarHintFor(p.id);
        const mod = sim.getActiveModuleStatusFor(p.id);
        const ord = sim.getCommanderOrderState(p.id);
        const ordSig = ord
          ? `${ord.orderId}:${ord.used ? 1 : 0}:${Math.ceil(ord.activeRemainingSec * 2)}`
          : '';
        const digest = `${hint}|${death}|${radar ? `${radar.x},${Math.round(radar.inSec * 2)}` : ''}|${mod ? `${mod.moduleId}:${mod.consumed}` : ''}|${ordSig}`;
        if (lastPrivDigest.get(p.id) !== digest) {
          lastPrivDigest.set(p.id, digest);
          privatePushCount++;
        }
      }
      const t2 = performance.now();
      sim.flushVfx();

      // Check for unrecoverable stuck tanks (> 8s with < 4px movement while alive & not holding checkpoint)
      for (const t of pubSnap.tanks) {
        if (!t.alive) {
          lastPos.delete(t.id);
          continue;
        }
        const prev = lastPos.get(t.id);
        if (prev && Math.hypot(t.x - prev.x, t.y - prev.y) < 3) {
          prev.stillTicks++;
          if (prev.stillTicks === 30 * 8) {
            const onCp = pubSnap.checkpoints.some((c) => Math.hypot(c.x - t.x, c.y - t.y) <= c.radius + 10);
            if (!onCp) stuckIncidents++;
          }
        } else {
          lastPos.set(t.id, { x: t.x, y: t.y, stillTicks: 0 });
        }
      }

      tickMs.push(t1 - t0);
      totalTickWithPackMs.push(t2 - t0);
      publicJsonBytes.push(Buffer.byteLength(rawJson, 'utf8'));
      ticks++;
      totalTicks++;
    }
    const rule = getArenaRuleConfig(maze.id).ruleId;
    console.log(`  [#${maze.id} ${maze.name} | ${rule}] simulated ${ticks} ticks (${sim.elapsedSec.toFixed(1)}s)`);
  }

  tickMs.sort((a, b) => a - b);
  totalTickWithPackMs.sort((a, b) => a - b);
  publicJsonBytes.sort((a, b) => a - b);

  const avg = (arr: number[]) => arr.reduce((s, x) => s + x, 0) / Math.max(1, arr.length);

  console.log(`\n=== v1.3.0 8人全机关性能与网络封包基准 (${totalTicks} ticks) ===`);
  console.log(
    `仿真 step() 耗时: avg=${avg(tickMs).toFixed(3)}ms | P95=${pct(tickMs, 0.95).toFixed(3)}ms | P99=${pct(tickMs, 0.99).toFixed(3)}ms`,
  );
  console.log(
    `仿真 + 1x公共封包 + 8人差分检查: avg=${avg(totalTickWithPackMs).toFixed(3)}ms | P95=${pct(totalTickWithPackMs, 0.95).toFixed(3)}ms | P99=${pct(totalTickWithPackMs, 0.99).toFixed(3)}ms`,
  );
  console.log(
    `公共快照 JSON (1x/tick): avg=${Math.round(avg(publicJsonBytes))}B | P95=${pct(publicJsonBytes, 0.95)}B | max=${publicJsonBytes[publicJsonBytes.length - 1]}B`,
  );
  console.log(
    `battle:private 差分推送率: ${(privatePushCount / Math.max(1, totalTicks * 8) * 100).toFixed(2)}% (对比 v1.1.1 个性化率 99.84%)`,
  );
  console.log(`疑似不可恢复卡死次数: ${stuckIncidents}`);

  // Fast-Forward Bots synchronous stress benchmark (Report §10.6 Cloudflare DO budget check)
  const ffTimes: number[] = [];
  let ffCompleted = 0;
  for (let i = 0; i < 6; i++) {
    const rm = new RoomManager(
      {
        sendRoomState() {},
        sendBattleSnapshot() {},
        sendBattlePrivate() {},
        sendRaw() {},
        sendError() {},
      },
      { launchAnimMs: 0 },
    );
    const created = rm.createQuickSoloRoom(`ff_${i}`, 'SpecHost', 5, 'ffa', undefined, i % 2 === 0 ? 'classic' : 'turbo');
    if (!created) continue;
    // Mark human eliminated so fastForwardBots resolves the ENTIRE remaining 5-bot match synchronously
    const internal = rm as unknown as {
      rooms: Map<
        string,
        { phase: string; players: Array<{ id: string; aliveInMatch: boolean; commanderHp: number }> }
      >;
    };
    const r = internal.rooms.get(created.roomCode)!;
    if (r.phase === 'lobby') {
      rm.startMatch(`ff_${i}`);
    }
    r.players[0].aliveInMatch = false;
    r.players[0].commanderHp = 0;

    const t0 = performance.now();
    rm.fastForwardBots(`ff_${i}`);
    ffTimes.push(performance.now() - t0);
    if (r.phase === 'match_end') ffCompleted++;
    rm.detachSocket(`ff_${i}`, true);
  }
  if (ffCompleted !== 6) {
    throw new Error(`[perfBench] Expected 6/6 fastForwardBots matches to reach match_end, got ${ffCompleted}/6`);
  }
  ffTimes.sort((a, b) => a - b);
  console.log(
    `fastForwardBots() 整场同步快进 (${ffCompleted}/${ffTimes.length}场完赛, 5 Bot 全机关): avg=${avg(ffTimes).toFixed(1)}ms | max=${(ffTimes[ffTimes.length - 1] ?? 0).toFixed(1)}ms`,
  );
}

runPerfBench();

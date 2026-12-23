import { AI_PERSONAS, MAZE_BY_ID } from '@tank-war/shared';
import { BattleSimulation } from '../../../server/src/engine/simulation';
import { opponentBuild, type Practice, type PracticeFrame } from './training';

// Each run owns its worker, including the seeded random stream. Live matches use the server.
let simulation: BattleSimulation;
let timer: ReturnType<typeof setInterval> | undefined;

function step() {
  simulation.step(1 / 30);
  const snapshot = simulation.buildSnapshot('self', 30);
  const result = simulation.result;
  const packet: PracticeFrame = { snapshot, triggeredBy: simulation.getCommanderOrderState('self')?.triggeredBy };
  if (result) {
    packet.won = result.winnerOwnerKey === 'self';
    packet.damage = result.perPlayerStats.self.damageDealt;
    clearInterval(timer);
  }
  self.postMessage(packet);
  simulation.flushVfx();
}

self.onmessage = (event: MessageEvent<Practice | number | 'order'>) => {
  const data = event.data;
  if (data === 'order') {
    simulation.requestCommanderOrder('self');
    return;
  }
  clearInterval(timer);
  if (typeof data !== 'number') {
    let seed = data.seed >>> 0;
    Math.random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const bot = AI_PERSONAS[data.opponent];
    simulation = new BattleSimulation(1, 'ffa', MAZE_BY_ID[data.mazeId], [
      { id: 'self', name: '我', color: '#d9440d', teamId: null, aiDifficulty: 'high',
        attributes: data.attributes, strategy: data.strategy, commanderOrder: data.commanderOrder },
      { id: 'bot', name: bot.name, color: '#2563eb', teamId: null, attributes: opponentBuild(data), strategy: bot.strategy },
    ]);
  }
  const rate = typeof data === 'number' ? data : 1;
  if (rate > 0 && !simulation.finished) timer = setInterval(step, 1000 / (30 * rate));
};

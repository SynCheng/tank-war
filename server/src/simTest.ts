import { AI_PERSONAS, DEFAULT_ATTRIBUTES, MAZES, TANK_COLORS } from '@tank-war/shared';
import { BattleSimulation, type SimParticipant } from './engine/simulation.js';
import { runSimulationTests } from './simulationTest.js';
import { runRoomManagerTests } from './roomManagerTest.js';

runRoomManagerTests();
runSimulationTests();

console.log(`Loaded ${MAZES.length} verified mazes.`);
if (MAZES.length !== 20) {
  throw new Error(`Expected 20 mazes, got ${MAZES.length}`);
}

// Run an 8-tank headless simulation covering classic & new 10-attr HoF builds across multiple mazes!
const hofParticipants: SimParticipant[] = [
  {
    id: 'p1',
    name: '拆迁重炮',
    color: TANK_COLORS[0],
    teamId: null,
    attributes: { ...DEFAULT_ATTRIBUTES(), firepower: 9, ballistics: 3 },
    strategy: AI_PERSONAS.aggressive_shooter.strategy,
  },
  {
    id: 'p2',
    name: '磁吸几何',
    color: TANK_COLORS[1],
    teamId: null,
    attributes: { ...DEFAULT_ATTRIBUTES(), ballistics: 9, armor: 3 },
    strategy: AI_PERSONAS.ricochet_mage.strategy,
  },
  {
    id: 'p3',
    name: '狂热弹幕',
    color: TANK_COLORS[2],
    teamId: null,
    attributes: { ...DEFAULT_ATTRIBUTES(), fireRate: 9, mobility: 3 },
    strategy: AI_PERSONAS.aggressive_shooter.strategy,
  },
  {
    id: 'p4',
    name: '残影游侠',
    color: TANK_COLORS[3],
    teamId: null,
    attributes: { ...DEFAULT_ATTRIBUTES(), mobility: 9, tactics: 3 },
    strategy: AI_PERSONAS.speed_phantom.strategy,
  },
  {
    id: 'p5',
    name: '精密狙击',
    color: TANK_COLORS[4],
    teamId: null,
    attributes: { ...DEFAULT_ATTRIBUTES(), precision: 9, firepower: 3 },
    strategy: AI_PERSONAS.sniper_precision.strategy,
  },
  {
    id: 'p6',
    name: '过载电磁',
    color: TANK_COLORS[5],
    teamId: null,
    attributes: { ...DEFAULT_ATTRIBUTES(), emp: 9, tactics: 3 },
    strategy: AI_PERSONAS.emp_controller.strategy,
  },
  {
    id: 'p7',
    name: '哨戒工兵',
    color: TANK_COLORS[6],
    teamId: null,
    attributes: { ...DEFAULT_ATTRIBUTES(), engineering: 9, armor: 3 },
    strategy: AI_PERSONAS.turret_engineer.strategy,
  },
  {
    id: 'p8',
    name: '浴血狂战',
    color: TANK_COLORS[7],
    teamId: null,
    attributes: { ...DEFAULT_ATTRIBUTES(), sustain: 9, firepower: 3 },
    strategy: AI_PERSONAS.vampire_brawler.strategy,
  },
];

for (let i = 0; i < 3; i++) {
  const maze = MAZES[i * 5];
  const sim = new BattleSimulation(2, 'ffa', maze, hofParticipants);
  const dt = 1 / 30;
  let ticks = 0;
  while (!sim.finished && ticks < 30 * 90) {
    sim.step(dt);
    sim.flushVfx();
    ticks++;
  }
  if (!sim.finished || !sim.result) {
    throw new Error(`Simulation on maze ${maze.name} did not finish!`);
  }
  const snap = sim.buildSnapshot('p6');
  console.log(
    `[Maze #${maze.id} ${maze.name}] Finished in ${sim.result.durationSec}s | Winner: ${sim.result.winnerOwnerKey} | Walls destroyed: ${snap.destroyedWallIds.length}`,
  );
}

console.log('All headless simulation tests passed!');

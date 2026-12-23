import assert from 'node:assert/strict';
import { BattleSimulation } from '../server/src/engine/simulation.js';
import { HighlightRingBuffer } from '../client/src/game/arena/highlightBuffer.js';
import { type RoomStatePayload, type RoundHighlightMeta, GAME_CONSTANTS } from '@tank-war/shared';

const recorder = new HighlightRingBuffer();
const step = BattleSimulation.prototype.step;
let rounds = 0, events = 0, found = 0;
function settle(round: number, highlight?: RoundHighlightMeta) {
  recorder.sync({phase:'round_end', roomCode:'', round, lastRoundSummary: {round, highlight}} as RoomStatePayload);
}

// Instrument the real economy bench in this process only. No dropped packets.
BattleSimulation.prototype.step = function(dt) {
  step.call(this, dt);
  const frame = this.buildSnapshot(undefined, 30);
  if (this.result) frame.postBattleBanner = {
    winnerName: '', winnerColor: '', reason: 'elimination',
    totalSec: GAME_CONSTANTS.BATTLE_END_LINGER_SEC, remainingSec: GAME_CONSTANTS.BATTLE_END_LINGER_SEC,
  };
  recorder.ingest(frame);
  if (!this.result) return;
  rounds++;
  const h = this.result.highlight;
  settle(frame.round, h);
  if (h) {
    events++;
    const clip = recorder.extractClip(frame.round, h.timestampSec);
    if (clip.length) {
      assert(clip.some(f => f.elapsedSec === h.timestampSec));
      assert(clip.every(f => f.mazeId === frame.mazeId && f.elapsedSec >= h.timestampSec - 2.401 && f.elapsedSec <= h.timestampSec + 0.601));
      found++;
    }
    assert.equal(recorder.extractClip(frame.round + 1, h.timestampSec).length, 0);
    recorder.reset();
    assert.equal(recorder.extractClip(frame.round, h.timestampSec).length, 0);
  } else recorder.reset();
};

async function check() {
  try {
    await import('../server/src/econBench.js');
    console.log({ rounds, events, found });
    assert(events > 0 && found / events >= 0.95);
  } finally {
    BattleSimulation.prototype.step = step;
  }
}
check().catch(error => { console.error(error); process.exitCode = 1; });

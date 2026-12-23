import assert from 'node:assert/strict';
import {
  AI_PERSONA_LIST, DEFAULT_ATTRIBUTES, DEFAULT_STRATEGY, MAZE_BY_ID, computeBuildPointCost,
  type BattleSnapshot, type RoomStatePayload, type RoundSummary,
} from '@tank-war/shared';
import { OPENINGS, buildIssue, readBuilds } from '../client/src/game/builds.js';
import { safeLocalSet } from '../client/src/storage.js';
import { daily, opponentBuild, readProgress, recordPractice } from '../client/src/game/training.js';
import { personalRound, review, spawnTip } from '../client/src/game/review.js';
import { HighlightRingBuffer } from '../client/src/game/arena/highlightBuffer.js';

const floor = DEFAULT_ATTRIBUTES();
for (const opening of OPENINGS) {
  assert.equal(computeBuildPointCost(opening.attrs), 12);
  assert.equal(buildIssue(opening.attrs, 12, floor), '');
  assert.match(buildIssue(opening.attrs, 11, floor), /还差 1 点/);
}
assert.match(buildIssue(floor, 60, OPENINGS[0].attrs), /已锁定/);
assert.match(buildIssue({ ...floor, mobility: 9, armor: 9, firepower: 9 }, 60, floor), /紫章/);
const saved = { name: '试用', attrs: OPENINGS[0].attrs, strategy: DEFAULT_STRATEGY() };
safeLocalSet('a', JSON.stringify([saved, { ...saved, attrs: {} }, { ...saved, strategy: {} }]));
assert.deepEqual(readBuilds('a'), [saved]);
assert.deepEqual(readBuilds('b'), []);
safeLocalSet('a', '{');
assert.deepEqual(readBuilds('a'), []);

const midnight = Date.parse('2026-12-21T00:00:00+08:00');
const today = daily(midnight);
assert.deepEqual(daily(midnight + 86399999), today);
assert.equal(daily(midnight - 1).day + 1, today.day);
assert(MAZE_BY_ID[today.mazeId]);
for (const { id } of AI_PERSONA_LIST) {
  for (const budget of [12, 15, 24, 39, 60]) {
    const attrs = opponentBuild({ ...today, budget, opponent: id });
    assert.equal(computeBuildPointCost(attrs), budget);
    assert.equal(buildIssue(attrs, budget, floor), '');
  }
}
recordPractice('guest', today);
recordPractice('guest', today);
assert.equal(recordPractice('guest', { frame: 2 }).frame, 0);
assert.equal(recordPractice('guest', { frame: 1 }).frame, 1);
assert.deepEqual(readProgress('guest'), { wins: 1, frame: 1, last: today.day });
assert.equal(readProgress('other').wins, 0);
for (let i = 1; i < 7; i++) recordPractice('guest', { day: today.day + i });
assert.equal(recordPractice('guest', { frame: 3 }).frame, 3);

const rounds = [1, 2].map(round => ({
  round, placements: [{ isTeam: true, previousHp: 3, remainingHp: 0, pointsTotalGained: 20,
    memberBreakdowns: [{ playerId: 'me', pointsTotalGained: 4 + round, damageTakenByCause: { poison: 5, direct: 6 } },
      { playerId: 'mate', pointsTotalGained: 14, damageTakenByCause: { poison: 50 } }] }],
})) as unknown as RoundSummary[];
assert.equal(personalRound(rounds[0], 'me')?.lost, 3);
assert.equal(personalRound(rounds[0], 'spectator'), undefined);
const recap = review(rounds, 'me');
assert.equal(recap.total, 11);
assert.equal(recap.best?.round, 2);
assert.equal(recap.main, '直射 12');
assert.match(spawnTip({ config: { mode: 'team' }, selfId: 'me', nextArena: { mazeId: today.mazeId },
  roundSpawns: [{ playerId: 'me', teamId: 0, x: 5, y: 5 }, { playerId: 'mate', teamId: 0, x: 6, y: 5 },
    { playerId: 'foe', teamId: 1, x: 1, y: 5 }] } as RoomStatePayload), /敌方在西侧/);

const buffer = new HighlightRingBuffer();
const frame = (seq: number, elapsedSec: number, death = false) => buffer.ingest({
  round: 1, seq, elapsedSec, vfx: death ? [{ type: 'kill' }] : [],
} as BattleSnapshot);
buffer.reset(1, 'first');
for (let i = 1; i <= 90; i++) frame(i, i / 30, i === 45);
frame(45, 1.5, true);
assert.equal(buffer.extractClip(1, 1.5).filter(f => f.elapsedSec === 1.5).length, 1);
assert.equal(buffer.extractClip(1, 1.4).length, 0);
buffer.sync({ matchId: 'first', phase: 'prep', round: 2, lastRoundSummary: {
  round: 1, highlight: { timestampSec: 1.5 },
} } as RoomStatePayload);
assert(buffer.extractClip(1, 1.5).length);
buffer.sync({ matchId: 'second', phase: 'battle', round: 1 } as RoomStatePayload);
assert.equal(buffer.extractClip(1, 1.5).length, 0);
for (let i = 1; i <= 30; i++) frame(i, i / 30);
frame(45, 1.5, true);
assert.equal(buffer.extractClip(1, 1.5).length, 0, 'reject discontinuous footage');
console.log('Build, training, daily, team review and replay edge cases passed.');

import assert from 'node:assert/strict';
import {
  buildContextualRulebook,
  ENERGY_CANISTER_CONSTANTS,
  PACE_PRESETS,
  validateRulebookCoverage,
} from '@tank-war/shared';

const coverage = validateRulebookCoverage();
assert.equal(coverage.ok, true, `Rulebook coverage failed: ${coverage.errors.join('; ')}`);

// 1. Default outside-room context = Classic
const outside = buildContextualRulebook();
assert.equal(outside.inRoom, false);
assert.equal(outside.commanderStartHp, PACE_PRESETS.classic.commanderStartHp);
assert.equal(outside.openingPoints, PACE_PRESETS.classic.openingPoints);
assert.equal(outside.baseRoundPoints, PACE_PRESETS.classic.baseRoundPoints);
assert.equal(outside.allowManualCommanderOrder, true);

// 2. Turbo mode context
const turbo = buildContextualRulebook({
  config: {
    mode: 'team',
    pace: 'turbo',
    prepDurationSec: 18,
    respecChestForTeam: false,
    teamCount: 4,
    aiDifficulty: 'medium',
    allowManualCommanderOrder: false,
  },
  round: 1,
});
assert.equal(turbo.inRoom, true);
assert.equal(turbo.commanderStartHp, 60);
assert.equal(turbo.openingPoints, 15);
assert.equal(turbo.baseRoundPoints, 3);
assert.equal(turbo.prepDurationSec, 18);
assert.equal(turbo.allowManualCommanderOrder, false);
assert.equal(turbo.teamCanisterWarning, true);
assert.equal(turbo.unlockedSystems.tacticalModules, false);

// 3. One-life mutator overrides HP & opening points
const oneLife = buildContextualRulebook({
  config: {
    mode: 'ffa',
    pace: 'classic',
    mutators: ['one_life'],
    prepDurationSec: 25,
    respecChestForTeam: false,
    teamCount: 2,
    aiDifficulty: 'medium',
  },
  round: 1,
});
assert.equal(oneLife.isOneLife, true);
assert.equal(oneLife.commanderStartHp, 1);
assert.equal(oneLife.openingPoints, 24);
assert.equal(oneLife.unlockedSystems.respecChests, false);

// 4. Energy canister base damage matches live constant
assert.equal(ENERGY_CANISTER_CONSTANTS.BASE_DAMAGE, 34);

console.log('[rulebookTest] All contextual rulebook & coverage checks passed.');

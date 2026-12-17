import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  BOARD_CATALOG,
  DEFAULT_BOARD_ID,
  DEFAULT_POSTER_ID,
  POSTER_CATALOG,
} from '@tank-war/shared';
import { AccountService } from './account/accountService.js';
import { createMailer } from './account/mailer.js';
import { NodeSqliteExecutor } from './account/sqliteStore.js';

// Read configured local redeem code strictly inside test (never hardcoded in app source)
const redeemDoc = fs.readFileSync('docs/reviews/收藏兑换码.md', 'utf8');
const redeemMatch = redeemDoc.match(/`([^`]+)`/);
assert(redeemMatch, 'Local redeem code review doc must exist for test verification');
const LIVE_REDEEM_CODE = redeemMatch[1];

async function run(): Promise<void> {
  let fakeNow = 1_750_000_000_000;
  let dynamicPosters = POSTER_CATALOG.map((p) => p.id);
  let dynamicBoards = BOARD_CATALOG.map((b) => b.id);

  const db = new NodeSqliteExecutor(':memory:');
  const svc = new AccountService(db, {
    mailer: createMailer({ devExposeLinks: true }),
    now: () => fakeNow,
    getCatalog: () => ({ posterIds: dynamicPosters, boardIds: dynamicBoards }),
  });
  await svc.ensureSchema();

  // 1. Register without email, isolate two accounts with the SAME displayName "北辰"
  const regBeichen = await svc.register({
    username: 'beichen_01',
    password: 'StrongPassword#2026',
    displayName: '北辰',
    ipKey: 'test-1',
  });
  assert.equal(regBeichen.body.ok, true);
  assert.ok(regBeichen.setSession?.token);
  const beichenToken = regBeichen.setSession!.token;
  const beichenProfileId = regBeichen.body.profile!.profileId;

  const regBeichen2 = await svc.register({
    username: 'beichen_02',
    password: 'AnotherStrong#2026',
    displayName: '北辰',
    ipKey: 'test-2',
  });
  assert.equal(regBeichen2.body.ok, true);
  assert.notEqual(regBeichen2.body.profile!.profileId, beichenProfileId, 'Same displayName must have isolated profileId');

  // Seed 北辰 (beichen_01): 12 wins, owns GPT + Claude posters + dusk_hangar board, equipped Claude + dusk_hangar
  for (let i = 1; i <= 12; i++) {
    await svc.applyMatchRewards([
      {
        matchId: `seed-m-${i}`,
        roomCode: 'SEED',
        profileId: beichenProfileId,
        playerId: 'p1',
        wonMatch: true,
        roundWins: 2,
        capturesTotal: 1,
        killsTotal: 2,
        wallsBrokenTotal: 1,
        maxSingleRoundKills: 1,
        maxWinStreak: 2,
        tripleRicochetKills: 0,
        decisiveClutch10Pct: i === 1,
        awardIds: i === 1 ? ['demolition_chief'] : [],
      },
    ]);
  }
  // Duplicate settlement for seed-m-1 must NOT increment wins beyond 12!
  await svc.applyMatchRewards([
    {
      matchId: 'seed-m-1',
      roomCode: 'SEED',
      profileId: beichenProfileId,
      playerId: 'p1',
      wonMatch: true,
      roundWins: 5,
      capturesTotal: 5,
      killsTotal: 5,
      wallsBrokenTotal: 5,
      maxSingleRoundKills: 5,
      maxWinStreak: 5,
      tripleRicochetKills: 1,
      decisiveClutch10Pct: true,
      awardIds: ['ricochet_phd'],
    },
  ]);

  const equipBeichen = await svc.equipCosmetics({
    sessionToken: beichenToken,
    posterId: 'ai_claude',
    boardId: 'board_dusk_hangar',
  });
  assert.equal(equipBeichen.body.ok, true);
  assert.equal(equipBeichen.body.profile!.stats.winsTotal, 12, 'Idempotent ledger must prevent double win count');
  assert.equal(equipBeichen.body.profile!.equippedPosterId, 'ai_claude');
  assert.equal(equipBeichen.body.profile!.equippedBoardId, 'board_dusk_hangar');
  assert.equal(equipBeichen.body.profile!.ownedBoards.includes('board_twin_observatory'), false);

  // Optimistic concurrency conflict check on equip
  const staleEquip = await svc.equipCosmetics({
    sessionToken: beichenToken,
    posterId: 'ai_gpt',
    expectedVersion: equipBeichen.body.profile!.profileVersion - 1,
  });
  assert.equal(staleEquip.status, 409);
  assert.equal(staleEquip.body.conflict, true);

  // 2. Section 7.3 Walkthrough — Guest "小岚" (3 wins, GPT poster, Twin Observatory board, equipped GPT + Twin Observatory)
  // Path A: Register new account -> preserves ALL 3 wins, loadout, items & achievements
  const guestA = await svc.ensureGuest(null, '小岚');
  const guestAToken = guestA.setSession!.token;
  for (let i = 1; i <= 3; i++) {
    await svc.applyMatchRewards([
      {
        matchId: `guestA-${i}`,
        roomCode: 'GA',
        profileId: guestA.profileId,
        playerId: 'g1',
        wonMatch: true,
        roundWins: 1,
        capturesTotal: 1,
        killsTotal: 1,
        wallsBrokenTotal: 0,
        maxSingleRoundKills: 1,
        maxWinStreak: 2,
        tripleRicochetKills: i === 1 ? 1 : 0,
        decisiveClutch10Pct: false,
        awardIds: [],
      },
    ]);
  }
  const eqGuestA = await svc.equipCosmetics({
    sessionToken: guestAToken,
    posterId: 'ai_gpt',
    boardId: 'board_twin_observatory',
  });
  assert.equal(eqGuestA.body.ok, true);

  // Username conflict must NOT destroy guestA profile
  const conflictReg = await svc.register({
    sessionToken: guestAToken,
    username: 'beichen_01',
    password: 'StrongPassword#999',
    ipKey: 'test-conflict',
  });
  assert.equal(conflictReg.status, 409);
  const stillGuestA = await svc.getMe(guestAToken);
  assert.equal(stillGuestA.body.profile?.kind, 'guest');
  assert.equal(stillGuestA.body.profile?.stats.winsTotal, 3);

  // Successful registration from guestA keeps SAME profileId & ALL progress!
  const upgradeA = await svc.register({
    sessionToken: guestAToken,
    username: 'xiaolan_new',
    password: 'StrongPassword#999',
    ipKey: 'test-upgrade',
  });
  assert.equal(upgradeA.body.ok, true);
  assert.equal(upgradeA.body.profile?.profileId, guestA.profileId);
  assert.equal(upgradeA.body.profile?.stats.winsTotal, 3);
  assert.equal(upgradeA.body.profile?.equippedPosterId, 'ai_gpt');
  assert.equal(upgradeA.body.profile?.equippedBoardId, 'board_twin_observatory');
  assert.equal(upgradeA.body.profile?.stats.earnedFeats.includes('triple_ricochet_kill'), true);

  // Path B: Guest "小岚2" logs into existing account "beichen_01" -> ONLY unions missing cosmetics!
  const guestB = await svc.ensureGuest(null, '小岚');
  const guestBToken = guestB.setSession!.token;
  for (let i = 1; i <= 3; i++) {
    await svc.applyMatchRewards([
      {
        matchId: `guestB-${i}`,
        roomCode: 'GB',
        profileId: guestB.profileId,
        playerId: 'g2',
        wonMatch: true,
        roundWins: 1,
        capturesTotal: 1,
        killsTotal: 1,
        wallsBrokenTotal: 0,
        maxSingleRoundKills: 1,
        maxWinStreak: 2,
        tripleRicochetKills: i === 1 ? 1 : 0,
        decisiveClutch10Pct: false,
        awardIds: [],
      },
    ]);
  }
  await svc.equipCosmetics({
    sessionToken: guestBToken,
    posterId: 'ai_gpt',
    boardId: 'board_twin_observatory',
  });

  const previewB = await svc.previewLogin({
    sessionToken: guestBToken,
    username: 'beichen_01',
    password: 'StrongPassword#2026',
    ipKey: 'test-merge-preview',
  });
  assert.equal(previewB.body.ok, true);
  assert.equal(previewB.body.requiresConfirm, true);
  assert.deepEqual(previewB.body.newBoardsToMerge, ['board_twin_observatory']);
  assert.equal(previewB.body.guestUnmergedProgress.winsTotal, 3);

  const confirmB = await svc.confirmLogin({
    sessionToken: guestBToken,
    username: 'beichen_01',
    password: 'StrongPassword#2026',
    ipKey: 'test-merge-confirm',
  });
  assert.equal(confirmB.body.ok, true);
  assert.deepEqual(confirmB.body.mergedBoards, ['board_twin_observatory']);
  assert.equal(confirmB.body.profile!.stats.winsTotal, 12, 'Target wins must remain 12 (NOT 15!)');
  assert.equal(confirmB.body.profile!.equippedPosterId, 'ai_claude', 'Target poster loadout unchanged');
  assert.equal(confirmB.body.profile!.equippedBoardId, 'board_dusk_hangar', 'Target board loadout unchanged');
  assert.equal(
    confirmB.body.profile!.stats.earnedFeats.includes('triple_ricochet_kill'),
    false,
    'Merged cosmetic must NOT fake-unlock combat feat on target account',
  );
  // Old guestB session must be revoked!
  const oldGuestBMe = await svc.getMe(guestBToken);
  assert.equal(oldGuestBMe.body.profile, null, 'Merged guest session must be terminated');

  // 3. Email bind, verification & 15-min single-use password reset
  const activeBeichenToken = confirmB.setSession!.token;
  // Before verification, password reset must NOT send a reset link
  const resetBeforeEmail = await svc.requestPasswordReset({
    identifier: 'beichen_01',
    originUrl: 'https://tankwar.bond',
    ipKey: 'test-reset-1',
  });
  assert.equal(resetBeforeEmail.body.ok, true);
  assert.equal(resetBeforeEmail.body.devPreviewLink, undefined, 'Unbound account must not issue reset link');

  const bindRes = await svc.bindEmail({
    sessionToken: activeBeichenToken,
    currentPassword: 'StrongPassword#2026',
    email: 'beichen@example.com',
    originUrl: 'https://tankwar.bond',
  });
  assert.equal(bindRes.body.ok, true);
  assert.ok(bindRes.body.devPreviewLink);
  const verifyToken = new URL(bindRes.body.devPreviewLink!).searchParams.get('verify_email')!;
  const verifyRes = await svc.verifyEmailToken(verifyToken);
  assert.equal(verifyRes.body.ok, true);
  // Re-using verification token fails
  assert.equal((await svc.verifyEmailToken(verifyToken)).body.ok, false);

  // Request password reset -> use single-use link -> old sessions revoked!
  const forgotRes = await svc.requestPasswordReset({
    identifier: 'beichen@example.com',
    originUrl: 'https://tankwar.bond',
    ipKey: 'test-reset-2',
  });
  assert.ok(forgotRes.body.devPreviewLink);
  const resetToken = new URL(forgotRes.body.devPreviewLink!).searchParams.get('reset_token')!;
  const resetDone = await svc.confirmPasswordReset({
    token: resetToken,
    newPassword: 'ResetStrong#2026',
  });
  assert.equal(resetDone.body.ok, true);
  // Single-use token cannot be reused
  assert.equal(
    (await svc.confirmPasswordReset({ token: resetToken, newPassword: 'AnotherPass#2026' })).body.ok,
    false,
  );
  // Old session is revoked after password reset
  assert.equal((await svc.getMe(activeBeichenToken)).body.profile, null);

  // 4. Unified Repeatable Redeem Code (Section 6.5)
  const freshGuest = await svc.ensureGuest(null, '兑换测试');
  const fgToken = freshGuest.setSession!.token;

  // Wrong code does nothing
  const badRedeem = await svc.redeemCode({ sessionToken: fgToken, rawCode: 'wrong-code', ipKey: 'r1' });
  assert.equal(badRedeem.body.ok, false);

  // First valid redeem unlocks all currently released posters + boards (excluding defaults already owned)
  const r1 = await svc.redeemCode({ sessionToken: fgToken, rawCode: LIVE_REDEEM_CODE, ipKey: 'r1' });
  assert.equal(r1.body.ok, true);
  assert.equal(r1.body.addedPosters.length, POSTER_CATALOG.length - 1);
  assert.equal(r1.body.addedBoards.length, BOARD_CATALOG.length - 1);
  assert.equal(r1.body.profile!.stats.winsTotal, 0, 'Redeem must NOT alter wins');

  // Repeat redeem before catalog update grants 0 new items
  const r2 = await svc.redeemCode({ sessionToken: fgToken, rawCode: LIVE_REDEEM_CODE, ipKey: 'r1' });
  assert.equal(r2.body.ok, true);
  assert.equal(r2.body.addedPosters.length, 0);
  assert.equal(r2.body.addedBoards.length, 0);

  // Simulate future release adding 1 new poster + 1 new board -> re-redeeming unlocks ONLY those 2 new items!
  dynamicPosters = [...dynamicPosters, 'anime_future_new'];
  dynamicBoards = [...dynamicBoards, 'board_future_new'];
  const r3 = await svc.redeemCode({ sessionToken: fgToken, rawCode: LIVE_REDEEM_CODE, ipKey: 'r1' });
  assert.equal(r3.body.ok, true);
  assert.deepEqual(r3.body.addedPosters, ['anime_future_new']);
  assert.deepEqual(r3.body.addedBoards, ['board_future_new']);

  // Verify default items always present
  assert.ok(r3.body.profile!.ownedPosters.includes(DEFAULT_POSTER_ID));
  assert.ok(r3.body.profile!.ownedBoards.includes(DEFAULT_BOARD_ID));

  db.close();
  console.log('[accountStoreTest] All account, cloud save, guest merge, email recovery & repeatable redeem tests passed!');
}

void run();

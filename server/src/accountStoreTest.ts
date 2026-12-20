import assert from 'node:assert/strict';
import {
  BOARD_CATALOG,
  DEFAULT_BOARD_ID,
  DEFAULT_POSTER_ID,
  POSTER_CATALOG,
} from '@tank-war/shared';
import { AccountService } from './account/accountService.js';
import { sha256Hex } from './account/crypto.js';
import { handleAccountApiRequest, parseCookieHeader } from './account/httpHandler.js';
import { createMailer } from './account/mailer.js';
import { isWebSocketOriginAllowed } from './account/originPolicy.js';
import { NodeSqliteExecutor } from './account/sqliteStore.js';
import type { SqlBatchStatement, SqlExecutor, SqlParam } from './account/store.js';

// Self-contained synthetic test code (never depends on local review docs)
const TEST_REDEEM_CODE = 'TANKWAR-UNIT-TEST-REDEEM-2026';

async function run(): Promise<void> {
  let fakeNow = 1_750_000_000_000;
  let dynamicPosters = POSTER_CATALOG.map((p) => p.id);
  let dynamicBoards = BOARD_CATALOG.map((b) => b.id);
  const testRedeemSha256 = await sha256Hex(TEST_REDEEM_CODE.trim().toLowerCase());

  const db = new NodeSqliteExecutor(':memory:');
  const svc = new AccountService(db, {
    redeemCodeSha256: testRedeemSha256,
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
  const r1 = await svc.redeemCode({ sessionToken: fgToken, rawCode: TEST_REDEEM_CODE, ipKey: 'r1' });
  assert.equal(r1.body.ok, true);
  assert.equal(r1.body.addedPosters.length, POSTER_CATALOG.length - 1);
  assert.equal(r1.body.addedBoards.length, BOARD_CATALOG.length - 1);
  assert.equal(r1.body.profile!.stats.winsTotal, 0, 'Redeem must NOT alter wins');

  // Repeat redeem before catalog update grants 0 new items
  const r2 = await svc.redeemCode({ sessionToken: fgToken, rawCode: TEST_REDEEM_CODE, ipKey: 'r1' });
  assert.equal(r2.body.ok, true);
  assert.equal(r2.body.addedPosters.length, 0);
  assert.equal(r2.body.addedBoards.length, 0);

  // Simulate future release adding 1 new poster + 1 new board -> re-redeeming unlocks ONLY those 2 new items!
  dynamicPosters = [...dynamicPosters, 'anime_future_new'];
  dynamicBoards = [...dynamicBoards, 'board_future_new'];
  const r3 = await svc.redeemCode({ sessionToken: fgToken, rawCode: TEST_REDEEM_CODE, ipKey: 'r1' });
  assert.equal(r3.body.ok, true);
  assert.deepEqual(r3.body.addedPosters, ['anime_future_new']);
  assert.deepEqual(r3.body.addedBoards, ['board_future_new']);

  // Verify default items always present
  assert.ok(r3.body.profile!.ownedPosters.includes(DEFAULT_POSTER_ID));
  assert.ok(r3.body.profile!.ownedBoards.includes(DEFAULT_BOARD_ID));

  // =========================================================================
  // 5. v2.0.1 P0 Regression Tests (S2, S3, S4, S5, S6)
  // =========================================================================

  // 5a. S2: Idempotent POST /api/auth/guest creates guest before match & preserves first win through register
  const g1 = await svc.ensureGuestSession({ sessionToken: null, displayName: '首胜游客', ipKey: 's2-ip' });
  assert.equal(g1.body.ok, true);
  assert.ok(g1.body.profile?.profileId);
  assert.ok(g1.setSession?.token);
  const g1Again = await svc.ensureGuestSession({
    sessionToken: g1.setSession!.token,
    displayName: '首胜游客',
    ipKey: 's2-ip',
  });
  assert.equal(g1Again.body.profile?.profileId, g1.body.profile!.profileId, 'S2: ensureGuestSession must be idempotent');
  assert.equal(g1Again.setSession, undefined, 'S2: existing guest must not reissue session');

  await svc.applyMatchRewards([
    {
      matchId: 'match_s2_first_win',
      roomCode: 'S2RM',
      playerId: 'p0',
      profileId: g1.body.profile!.profileId,
      wonMatch: true,
      roundWins: 3,
      capturesTotal: 2,
      wallsBrokenTotal: 0,
      maxWinStreak: 2,
      killsTotal: 3,
      maxSingleRoundKills: 1,
      tripleRicochetKills: 0,
      decisiveClutch10Pct: false,
      awardIds: [],
    },
  ]);
  const g1Reg = await svc.register({
    sessionToken: g1.setSession!.token,
    username: 's2_upgraded_user',
    password: 'StrongPassword#2026',
    ipKey: 's2-reg',
  });
  assert.equal(g1Reg.body.ok, true);
  assert.equal(g1Reg.body.profile!.profileId, g1.body.profile!.profileId, 'S2: register must keep guest profileId');
  assert.equal(g1Reg.body.profile!.stats.winsTotal, 1, 'S2: first win must survive upgrade to registered');
  assert.ok(g1Reg.body.profile!.ownedPosters.includes('ai_gpt'), 'S2: first-win ai_gpt unlock must survive');

  // 5b. S3: Fault-injected reward ledger rolls back cleanly, stays pending, and replays EXACTLY ONCE
  const s3Guest = await svc.ensureGuestSession({ sessionToken: null, displayName: '账本容错', ipKey: 's3-ip' });
  const s3Pid = s3Guest.body.profile!.profileId;
  let failNextProfileUpdate = true;
  const faultDb: SqlExecutor = {
    all: (sql, params) => db.all(sql, params),
    first: (sql, params) => db.first(sql, params),
    execStatements: (stmts) => db.execStatements(stmts),
    transaction: (fn) => db.transaction(fn),
    async run(sql: string, params?: readonly SqlParam[]) {
      if (failNextProfileUpdate && sql.includes('UPDATE profiles') && sql.includes('wins_total = wins_total +')) {
        failNextProfileUpdate = false;
        throw new Error('INJECTED_DISK_IO_ERROR');
      }
      return db.run(sql, params);
    },
    async batch(statements: readonly SqlBatchStatement[]) {
      return db.transaction(async () => {
        const res: Array<{ changes: number }> = [];
        for (const s of statements) {
          res.push(await faultDb.run(s.sql, s.params ?? []));
        }
        return res;
      });
    },
  };
  const faultSvc = new AccountService(faultDb, {
    redeemCodeSha256: testRedeemSha256,
    mailer: createMailer({ devExposeLinks: true }),
    now: () => fakeNow,
  });
  const s3Ev = {
    matchId: 'match_s3_fault_test',
    roomCode: 'S3RM',
    playerId: 'p0',
    profileId: s3Pid,
    wonMatch: true,
    roundWins: 2,
    capturesTotal: 1,
    wallsBrokenTotal: 0,
    maxWinStreak: 1,
    killsTotal: 2,
    maxSingleRoundKills: 1,
    tripleRicochetKills: 0,
    decisiveClutch10Pct: false,
    awardIds: [],
  };
  let s3Threw = false;
  try {
    await faultSvc.applyMatchRewards([s3Ev]);
  } catch {
    s3Threw = true;
  }
  assert.equal(s3Threw, true, 'S3: injected DB failure must surface error');
  assert.equal((await svc.loadProfilePayload(s3Pid))!.stats.winsTotal, 0, 'S3: failed tx must roll back wins_total to 0');
  assert.equal(await svc.getPendingRewardCount(), 1, 'S3: failed settlement must remain pending in ledger');

  // Replay via retryPendingMatchRewards -> succeeds once; 10 more replays stay idempotent
  const replayedCount = await svc.retryPendingMatchRewards();
  assert.equal(replayedCount, 1, 'S3: retryPendingMatchRewards must settle pending ledger');
  assert.equal(await svc.getPendingRewardCount(), 0, 'S3: pending count must drop to 0');
  assert.equal((await svc.loadProfilePayload(s3Pid))!.stats.winsTotal, 1, 'S3: wins_total must equal 1 after replay');
  for (let rep = 0; rep < 10; rep++) {
    await svc.applyMatchRewards([s3Ev]);
  }
  assert.equal((await svc.loadProfilePayload(s3Pid))!.stats.winsTotal, 1, 'S3: 10 replays must NEVER double-credit');

  // 5c. S4: Concurrent equipCosmetics CAS barrier -> EXACTLY 1 succeeds, other receives 409 conflict
  const casProfile = (await svc.loadProfilePayload(beichenProfileId))!;
  const casVer = casProfile.profileVersion;
  let readsAtBarrier = 0;
  let releaseBarrier!: () => void;
  const barrierPromise = new Promise<void>((r) => {
    releaseBarrier = r;
  });
  const barrierDb: SqlExecutor = {
    all: (sql, params) => db.all(sql, params),
    run: (sql, params) => db.run(sql, params),
    execStatements: (stmts) => db.execStatements(stmts),
    batch: (stmts) => db.batch(stmts),
    transaction: (fn) => db.transaction(fn),
    async first<T = Record<string, unknown>>(sql: string, params?: readonly SqlParam[]) {
      const row = await db.first<T>(sql, params);
      if (sql.includes('SELECT * FROM profiles WHERE id = ?') && params?.[0] === beichenProfileId) {
        readsAtBarrier++;
        if (readsAtBarrier === 2) releaseBarrier();
        if (readsAtBarrier <= 2) await barrierPromise;
      }
      return row;
    },
  };
  const barrierSvc = new AccountService(barrierDb, {
    redeemCodeSha256: testRedeemSha256,
    mailer: createMailer({ devExposeLinks: true }),
    now: () => fakeNow,
  });
  // Sign in fresh session for beichen_01 (after earlier reset)
  const freshLogin = await svc.previewLogin({
    username: 'beichen_01',
    password: 'ResetStrong#2026',
    ipKey: 'cas-login',
  });
  const casToken = freshLogin.setSession!.token;
  const [casA, casB] = await Promise.all([
    barrierSvc.equipCosmetics({ sessionToken: casToken, displayName: '北辰A', expectedVersion: casVer }),
    barrierSvc.equipCosmetics({ sessionToken: casToken, displayName: '北辰B', expectedVersion: casVer }),
  ]);
  const casOkCount = [casA, casB].filter((r) => r.body.ok).length;
  const casConflictCount = [casA, casB].filter((r) => r.status === 409 && r.body.conflict).length;
  assert.equal(casOkCount, 1, 'S4: exactly ONE concurrent same-version equip must succeed');
  assert.equal(casConflictCount, 1, 'S4: the competing same-version equip must fail with 409 conflict');
  assert.equal(
    (await svc.loadProfilePayload(beichenProfileId))!.profileVersion,
    casVer + 1,
    'S4: profileVersion must increment by exactly 1',
  );

  // 5d. S4: Concurrent dual-target guest merge -> AT MOST ONE account claims the guest & late rewards forward
  const raceGuest = await svc.ensureGuestSession({ sessionToken: null, displayName: '并发游客', ipKey: 's4-g' });
  const raceGuestToken = raceGuest.setSession!.token;
  const raceGuestPid = raceGuest.body.profile!.profileId;
  await svc.redeemCode({ sessionToken: raceGuestToken, rawCode: TEST_REDEEM_CODE, ipKey: 's4-redeem' });

  const [mA, mB] = await Promise.all([
    svc.confirmLogin({
      sessionToken: raceGuestToken,
      username: 'beichen_01',
      password: 'ResetStrong#2026',
      ipKey: 's4-mA',
    }),
    svc.confirmLogin({
      sessionToken: raceGuestToken,
      username: 'beichen_02',
      password: 'AnotherStrong#2026',
      ipKey: 's4-mB',
    }),
  ]);
  const mergedWinners = [mA, mB].filter(
    (r) => (r.body.mergedPosters?.length ?? 0) + (r.body.mergedBoards?.length ?? 0) > 0,
  );
  assert.equal(mergedWinners.length, 1, 'S4: at most ONE target account may claim a guest profile during concurrent merges');

  // Late match reward arriving for the already-merged guest profileId forwards to the winning target account!
  const winnerProfileId = mergedWinners[0].body.profile!.profileId;
  const winsBeforeLate = (await svc.loadProfilePayload(winnerProfileId))!.stats.winsTotal;
  await svc.applyMatchRewards([
    {
      matchId: 'match_s4_late_reward',
      roomCode: 'S4RM',
      playerId: 'p0',
      profileId: raceGuestPid,
      wonMatch: true,
      roundWins: 1,
      capturesTotal: 0,
      wallsBrokenTotal: 0,
      maxWinStreak: 1,
      killsTotal: 1,
      maxSingleRoundKills: 1,
      tripleRicochetKills: 0,
      decisiveClutch10Pct: false,
      awardIds: [],
    },
  ]);
  assert.equal(
    (await svc.loadProfilePayload(winnerProfileId))!.stats.winsTotal,
    winsBeforeLate + 1,
    'S4: late reward for merged guest must forward to target account',
  );

  // 5e. S5: Production mailer safety (no plaintext links in prod), unified confirmLogin rate limit,
  //         stale email verification guard, and 20 concurrent password-reset token consumption (at most 1 succeeds)
  const prodSvc = new AccountService(db, {
    redeemCodeSha256: testRedeemSha256,
    mailer: createMailer({ devExposeLinks: false }),
    now: () => fakeNow,
  });
  const prodForgot = await prodSvc.requestPasswordReset({
    identifier: 'beichen@example.com',
    originUrl: 'https://tankwar.bond',
    ipKey: 'prod-mail-ip',
  });
  assert.equal(prodForgot.status, 503, 'S5: unconfigured production mailer must disable password reset cleanly');
  assert.equal(prodForgot.body.devPreviewLink, undefined, 'S5: production must never return devPreviewLink');

  // Unified rate limit on confirmLogin (12 attempts max per 15 min)
  let hit429OnConfirm = false;
  for (let attempt = 0; attempt < 15; attempt++) {
    const res = await svc.confirmLogin({
      username: 'beichen_02',
      password: 'WrongPassword#999',
      ipKey: 'rl-confirm-ip',
    });
    if (res.status === 429) {
      hit429OnConfirm = true;
      break;
    }
  }
  assert.equal(hit429OnConfirm, true, 'S5: confirmLogin must enforce unified password auth rate limit');

  // Stale email verification link cannot overwrite a newer pending email
  const b2Login = await svc.previewLogin({
    username: 'beichen_02',
    password: 'AnotherStrong#2026',
    ipKey: 'b2-mail',
  });
  const b2Tok = b2Login.setSession!.token;
  const bindOld = await svc.bindEmail({
    sessionToken: b2Tok,
    currentPassword: 'AnotherStrong#2026',
    email: 'old@example.com',
    originUrl: 'https://tankwar.bond',
    ipKey: 'b2-bind',
  });
  const oldVerifyToken = new URL(bindOld.body.devPreviewLink!).searchParams.get('verify_email')!;
  const bindNew = await svc.bindEmail({
    sessionToken: b2Tok,
    currentPassword: 'AnotherStrong#2026',
    email: 'new@example.com',
    originUrl: 'https://tankwar.bond',
    ipKey: 'b2-bind',
  });
  const newVerifyToken = new URL(bindNew.body.devPreviewLink!).searchParams.get('verify_email')!;
  const staleRes = await svc.verifyEmailToken(oldVerifyToken);
  assert.equal(staleRes.body.ok, false, 'S5: superseded email verification token must be rejected');
  const freshRes = await svc.verifyEmailToken(newVerifyToken);
  assert.equal(freshRes.body.ok, true, 'S5: latest email verification token must succeed');
  assert.equal((await svc.getMe(b2Tok)).body.profile?.email, 'new@example.com');

  // 20 concurrent password reset confirmations with the same token -> AT MOST 1 succeeds
  const forgot20 = await svc.requestPasswordReset({
    identifier: 'new@example.com',
    originUrl: 'https://tankwar.bond',
    ipKey: 'forgot-20',
  });
  const resetTok20 = new URL(forgot20.body.devPreviewLink!).searchParams.get('reset_token')!;
  const resetResults = await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      svc.confirmPasswordReset({ token: resetTok20, newPassword: `ConcurrentPass#${2000 + i}` }),
    ),
  );
  assert.equal(
    resetResults.filter((r) => r.body.ok).length,
    1,
    'S5: among 20 concurrent password reset calls, EXACTLY 1 must succeed',
  );

  // 5f. S6: HTTP CSRF Origin allowlist, WebSocket Origin allowlist & canonical PUBLIC_ORIGIN
  const prodPolicy = {
    publicOrigin: 'https://tankwar.bond',
    allowedOrigins: ['https://www.tankwar.bond'],
    allowLocalhostDev: false,
  };
  const evilPost = new Request('https://tankwar.bond/api/auth/guest', {
    method: 'POST',
    headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
    body: '{}',
  });
  const evilRes = await handleAccountApiRequest(evilPost, svc, 's6-ip', prodPolicy);
  assert.equal(evilRes?.status, 403, 'S6: disallowed cross-origin POST must return 403');

  const crossSitePost = new Request('https://tankwar.bond/api/auth/guest', {
    method: 'POST',
    headers: { 'Sec-Fetch-Site': 'cross-site', 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(
    (await handleAccountApiRequest(crossSitePost, svc, 's6-ip', prodPolicy))?.status,
    403,
    'S6: Sec-Fetch-Site: cross-site POST must return 403',
  );

  const sameOriginPost = new Request('https://tankwar.bond/api/auth/guest', {
    method: 'POST',
    headers: { Origin: 'https://tankwar.bond', 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName: '来源校验' }),
  });
  assert.equal(
    (await handleAccountApiRequest(sameOriginPost, svc, 's6-ip2', prodPolicy))?.status,
    200,
    'S6: trusted same-origin POST must succeed',
  );

  assert.equal(
    isWebSocketOriginAllowed('https://evil.example', 'cross-site', new URL('https://tankwar.bond/ws/room/ABCD'), prodPolicy),
    false,
    'S6: disallowed cross-origin WebSocket handshake must be rejected',
  );
  assert.equal(
    isWebSocketOriginAllowed('https://tankwar.bond', 'same-origin', new URL('https://tankwar.bond/ws/room/ABCD'), prodPolicy),
    true,
    'S6: trusted origin WebSocket handshake must be allowed',
  );

  // 5g. Legacy v2.0.0 SQLite DB upgrade migration (match_reward_ledger without status/apply_nonce columns)
  {
    const legacyDb = new NodeSqliteExecutor(':memory:');
    await legacyDb.execStatements([
      `CREATE TABLE profiles (id TEXT PRIMARY KEY, kind TEXT NOT NULL, display_name TEXT NOT NULL, equipped_poster_id TEXT NOT NULL, equipped_board_id TEXT NOT NULL, profile_version INTEGER NOT NULL DEFAULT 1, wins_total INTEGER NOT NULL DEFAULT 0, round_wins_total INTEGER NOT NULL DEFAULT 0, captures_total INTEGER NOT NULL DEFAULT 0, merged_into_profile_id TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`,
      `CREATE TABLE match_reward_ledger (idempotency_key TEXT PRIMARY KEY, profile_id TEXT NOT NULL, match_id TEXT NOT NULL, event_type TEXT NOT NULL, payload_json TEXT NOT NULL, created_at INTEGER NOT NULL)`,
    ]);
    const legacySvc = new AccountService(legacyDb, { mailer: createMailer({ devExposeLinks: false }) });
    await legacySvc.ensureSchema();
    const g = await legacySvc.ensureGuestSession({ sessionToken: null, displayName: '旧库升级', ipKey: 'leg-ip' });
    assert.equal(g.body.ok, true, 'Legacy v2.0.0 DB must migrate cleanly without SQL error');
    assert.equal(await legacySvc.getPendingRewardCount(), 0);
    legacyDb.close();
  }

  // 5h. Malformed Cookie header safety + 413 body limit + D1 no-op transaction atomic batch parity
  {
    const parsedCookies = parseCookieHeader('broken=%ZZ; tankwar_sid=tok_ok');
    assert.equal(parsedCookies.tankwar_sid, 'tok_ok', 'Malformed unrelated cookie must not throw URIError');

    const bigReq = new Request('https://tankwar.bond/api/auth/guest', {
      method: 'POST',
      headers: { Origin: 'https://tankwar.bond', 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'A'.repeat(40_000) }),
    });
    const bigRes = await handleAccountApiRequest(bigReq, svc, 's6-big', prodPolicy);
    assert.equal(bigRes?.status, 413, 'Oversized JSON body must return 413 Payload Too Large');

    // Simulate Cloudflare D1 executor: transaction() is a no-op, batch() is atomic
    const rawD1 = new NodeSqliteExecutor(':memory:');
    const d1Like: SqlExecutor = {
      all: (sql, params) => rawD1.all(sql, params),
      first: (sql, params) => rawD1.first(sql, params),
      run: (sql, params) => rawD1.run(sql, params),
      execStatements: (stmts) => rawD1.execStatements(stmts),
      batch: (stmts) => rawD1.batch(stmts),
      transaction: <T>(fn: () => Promise<T>) => fn(),
    };
    const d1Svc = new AccountService(d1Like, {
      redeemCodeSha256: testRedeemSha256,
      mailer: createMailer({ devExposeLinks: true }),
    });
    await d1Svc.ensureSchema();

    // Register user A
    const regA = await d1Svc.register({
      username: 'd1_taken_user',
      password: 'Password123!',
      ipKey: 'd1-ip',
    });
    assert.equal(regA.body.ok, true);

    // Create guest B with a win, then attempt register with conflicting username -> guest kind MUST remain 'guest'
    const guestB = await d1Svc.ensureGuestSession({
      sessionToken: null,
      displayName: 'D1游客',
      ipKey: 'd1-ip2',
    });
    const guestBToken = guestB.setSession!.token;
    const guestBId = guestB.body.profile!.profileId;
    await d1Svc.applyMatchRewards([
      {
        matchId: 'd1-match-1',
        roomCode: 'D1RM',
        playerId: 'p1',
        profileId: guestBId,
        wonMatch: true,
        roundWins: 3,
        capturesTotal: 2,
        wallsBrokenTotal: 0,
        maxWinStreak: 2,
        killsTotal: 3,
        maxSingleRoundKills: 1,
        tripleRicochetKills: 0,
        decisiveClutch10Pct: false,
        awardIds: [],
      },
    ]);
    const afterReward = await d1Svc.loadProfilePayload(guestBId);
    assert.equal(afterReward?.stats.winsTotal, 1);
    assert.ok(afterReward?.ownedPosters.includes('ai_gpt'), 'D1 single-batch reward must unlock ai_gpt atomically');

    const conflictReg = await d1Svc.register({
      sessionToken: guestBToken,
      username: 'd1_taken_user',
      password: 'Password123!',
      ipKey: 'd1-ip2',
    });
    assert.equal(conflictReg.status, 409);

    // Now retry with a free username -> must still upgrade the SAME guest profile and keep wins + ai_gpt!
    const retryReg = await d1Svc.register({
      sessionToken: guestBToken,
      username: 'd1_fresh_user',
      password: 'Password123!',
      ipKey: 'd1-ip2',
    });
    assert.equal(retryReg.body.ok, true);
    assert.equal(retryReg.body.profile?.profileId, guestBId, 'D1 conflict rollback must preserve guest profile for retry');
    assert.equal(retryReg.body.profile?.stats.winsTotal, 1);
    assert.ok(retryReg.body.profile?.ownedPosters.includes('ai_gpt'));
    rawD1.close();
  }

  db.close();
  console.log('[accountStoreTest] All account, cloud save, guest merge, email recovery, redeem & v2.0.1 P0 (S2-S6) tests passed!');
}

void run();

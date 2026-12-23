import assert from 'node:assert/strict';
import {
  type BattlePrivateState,
  type BattleSnapshot,
  computeBuildPointCost,
  computeInterestPoints,
  computeRoundHpLoss,
  computeRoundScore,
  computeStreakBonus,
  countHofLines,
  DEFAULT_ATTRIBUTES,
  DEFAULT_STRATEGY,
  GAME_CONSTANTS,
  generate2KArchetype,
  isUnderdogForModules,
  PACE_PRESETS,
  type RoomStatePayload,
  WS_CLOSE_CODES,
} from '@tank-war/shared';
import { RoomManager, type RoomManagerOptions } from './roomManager.js';
import { handleRawWsMessage, SocketRateTracker } from './wsDispatcher.js';

interface FakeTimer {
  id: number;
  at: number;
  intervalMs: number | null;
  fn: () => void;
  cleared: boolean;
}

class FakeClock {
  now = 1_700_000_000_000;
  private nextId = 1;
  private timers = new Map<number, FakeTimer>();
  private origDateNow = Date.now;
  private origSetTimeout = globalThis.setTimeout;
  private origClearTimeout = globalThis.clearTimeout;
  private origSetInterval = globalThis.setInterval;
  private origClearInterval = globalThis.clearInterval;

  install(): void {
    Date.now = () => this.now;
    globalThis.setTimeout = ((fn: () => void, ms = 0) => {
      const id = this.nextId++;
      this.timers.set(id, {
        id,
        at: this.now + Math.max(0, ms),
        intervalMs: null,
        fn,
        cleared: false,
      });
      return id as unknown as ReturnType<typeof setTimeout>;
    }) as typeof setTimeout;
    globalThis.clearTimeout = ((id: unknown) => {
      const t = this.timers.get(id as number);
      if (t) {
        t.cleared = true;
        this.timers.delete(id as number);
      }
    }) as typeof clearTimeout;
    globalThis.setInterval = ((fn: () => void, ms = 0) => {
      const id = this.nextId++;
      const step = Math.max(1, ms);
      this.timers.set(id, {
        id,
        at: this.now + step,
        intervalMs: step,
        fn,
        cleared: false,
      });
      return id as unknown as ReturnType<typeof setInterval>;
    }) as typeof setInterval;
    globalThis.clearInterval = ((id: unknown) => {
      const t = this.timers.get(id as number);
      if (t) {
        t.cleared = true;
        this.timers.delete(id as number);
      }
    }) as typeof clearInterval;
  }

  advance(ms: number): void {
    const target = this.now + ms;
    while (true) {
      let next: FakeTimer | null = null;
      for (const t of this.timers.values()) {
        if (t.cleared) continue;
        if (t.at <= target && (!next || t.at < next.at || (t.at === next.at && t.id < next.id))) {
          next = t;
        }
      }
      if (!next) break;
      this.now = next.at;
      if (next.intervalMs !== null) {
        next.at += next.intervalMs;
      } else {
        this.timers.delete(next.id);
      }
      next.fn();
    }
    this.now = target;
  }

  restore(): void {
    this.timers.clear();
    Date.now = this.origDateNow;
    globalThis.setTimeout = this.origSetTimeout;
    globalThis.clearTimeout = this.origClearTimeout;
    globalThis.setInterval = this.origSetInterval;
    globalThis.clearInterval = this.origClearInterval;
  }
}

function createHarness(opts?: RoomManagerOptions) {
  const latestState = new Map<string, RoomStatePayload>();
  const errors = new Map<string, string[]>();
  const closed = new Map<string, Array<{ code?: number; reason?: string }>>();

  const rm = new RoomManager(
    {
      sendRoomState(socketId, payload) {
        latestState.set(socketId, payload);
      },
      sendBattleSnapshot() {
        // no-op for state machine tests
      },
      sendError(socketId, message) {
        const list = errors.get(socketId) ?? [];
        list.push(message);
        errors.set(socketId, list);
      },
      closeSocket(socketId, code, reason) {
        const list = closed.get(socketId) ?? [];
        list.push({ code, reason });
        closed.set(socketId, list);
      },
    },
    { launchAnimMs: 0, ...opts },
  );

  const rateTracker = new SocketRateTracker();
  const transport = {
    send(socketId: string, msg: { type: string; payload?: RoomStatePayload; message?: string }) {
      if (msg.type === 'room:state' && msg.payload) {
        latestState.set(socketId, msg.payload);
      } else if (msg.type === 'room:error' && msg.message) {
        const list = errors.get(socketId) ?? [];
        list.push(msg.message);
        errors.set(socketId, list);
      }
    },
    close(socketId: string, code?: number, reason?: string) {
      const list = closed.get(socketId) ?? [];
      list.push({ code, reason });
      closed.set(socketId, list);
    },
  };

  return { rm, latestState, errors, closed, rateTracker, transport };
}

export function runRoomManagerTests(): void {
  const clock = new FakeClock();
  clock.install();
  try {
    // 1. v2.0 3-second locked fast-start rule (14s -> clamped to 3s & locked; 1.6s -> NOT extended)
    {
      const { rm, latestState } = createHarness();
      const created = rm.createQuickSoloRoom('s1', 'Alice', 1, 'ffa');
      assert(created);
      rm.startMatch('s1');
      assert.equal(latestState.get('s1')?.phase, 'prep');
      assert.ok((latestState.get('s1')?.roundSpawns?.length ?? 0) === 2, 'Pre-assigned spawns must be published in prep');

      // Advance to 14s remaining, then ready -> must clamp to 3s & lock fast-start
      clock.advance((GAME_CONSTANTS.DEFAULT_PREP_SEC - 14) * 1000);
      const readyAt = clock.now;
      rm.setReady('s1', true);
      const stAfterReady = latestState.get('s1')!;
      assert.equal(stAfterReady.phase, 'prep');
      assert.equal(stAfterReady.prepFastStartLocked, true, 'Fast-start must lock ready once all humans ready');
      assert.equal(stAfterReady.phaseEndsAt - readyAt, 3000, '14s remaining must clamp to 3000ms');

      // Attempting unready or build edit during locked 3s window must be ignored
      rm.setReady('s1', false);
      rm.updateBuild('s1', { ...DEFAULT_ATTRIBUTES(), firepower: 6 }, DEFAULT_STRATEGY());
      assert.equal(latestState.get('s1')?.players.find((p) => p.id === created.playerId)?.ready, true);

      clock.advance(2999);
      assert.equal(latestState.get('s1')?.phase, 'prep', 'Must stay in prep until full 3s elapses');
      clock.advance(1);
      assert.equal(latestState.get('s1')?.phase, 'battle', 'Must enter battle exactly at 3s');
      rm.detachSocket('s1', true);

      // 1b. When <= 1.6s remaining, readying MUST NOT extend deadline
      const h2 = createHarness();
      const c2 = h2.rm.createQuickSoloRoom('s2', 'Bob', 1, 'ffa');
      assert(c2);
      h2.rm.startMatch('s2');
      const origDeadline = h2.latestState.get('s2')!.phaseEndsAt;
      clock.advance(GAME_CONSTANTS.DEFAULT_PREP_SEC * 1000 - 1600);
      h2.rm.setReady('s2', true);
      assert.equal(h2.latestState.get('s2')!.phaseEndsAt, origDeadline, '1.6s remaining must NOT be extended to 3s');
      clock.advance(1600);
      assert.equal(h2.latestState.get('s2')?.phase, 'battle');
      h2.rm.detachSocket('s2', true);

      // 1c. Two-step lobby + poster launch animation (1500ms) + rosterReady gate
      const h3 = createHarness({ launchAnimMs: 1500 });
      const c3 = h3.rm.createRoom('host1', 'Host');
      assert(c3);
      assert.equal(h3.latestState.get('host1')?.lobbyStep, 'settings');
      const j3 = h3.rm.joinRoom(c3.roomCode, 'guest1', 'Guest');
      assert(j3);
      h3.rm.setLobbyStep('host1', 'roster');
      assert.equal(h3.latestState.get('host1')?.lobbyStep, 'roster');
      h3.rm.startMatch('host1');
      assert.equal(h3.latestState.get('host1')?.phase, 'lobby');
      h3.rm.setRosterReady('guest1', true);
      h3.rm.setPlayerCosmetics('guest1', 'ai_gemini', 'board_twin_observatory');
      assert.equal(h3.latestState.get('guest1')?.players.find((p) => p.id === j3.playerId)?.rosterReady, true);
      h3.rm.startMatch('host1');
      assert.equal(h3.latestState.get('host1')?.phase, 'launching');
      clock.advance(1500);
      assert.equal(h3.latestState.get('host1')?.phase, 'prep');
      h3.rm.detachSocket('host1', true);
      h3.rm.detachSocket('guest1', true);
    }

    // 2. P1-01: Duplicate respec opId does not double-deduct coupon
    {
      const { rm, latestState } = createHarness();
      const created = rm.createQuickSoloRoom('s1', 'RespecTester', 1, 'ffa');
      assert(created);
      rm.startMatch('s1');

      const internalRoom = (rm as unknown as { rooms: Map<string, { players: Array<{ id: string; respecCoupons: number }> }> }).rooms.get(created.roomCode)!;
      internalRoom.players[0].respecCoupons = 2;

      rm.updateBuild('s1', { ...DEFAULT_ATTRIBUTES(), armor: 10 }, DEFAULT_STRATEGY());
      rm.useRespecCoupon('s1', 1, 'op-respec-1');
      rm.useRespecCoupon('s1', 1, 'op-respec-1');
      assert.equal(latestState.get('s1')?.phase, 'prep');
      assert.equal(latestState.get('s1')?.selfPrivate?.respecCoupons, 1, 'Duplicate opId must deduct only 1 coupon');
      rm.detachSocket('s1', true);
    }

    // 3. P0-02 + Dark-card reconnectToken: Stale socket close must not kick new socket; public ID alone cannot hijack
    {
      const { rm, latestState, closed } = createHarness();
      const created = rm.createRoom('sA', 'Alice');
      assert(created);
      const joined = rm.joinRoom(created.roomCode, 'sB_old', 'Bob');
      assert(joined);
      const bobToken = latestState.get('sB_old')?.selfPrivate?.reconnectToken;
      assert(bobToken && bobToken.length >= 16);

      // Attacker tries to hijack Bob using only public playerId without valid token
      const hijack = rm.joinRoom(created.roomCode, 'sEvil', 'Mallory', joined.playerId, 'wrong-token');
      assert.equal(hijack, null, 'Wrong reconnectToken must be rejected');

      // Legitimate refresh: sB_new connects BEFORE sB_old closes
      const reconnected = rm.joinRoom(
        created.roomCode,
        'sB_new',
        'Bob',
        joined.playerId,
        bobToken,
      );
      assert(reconnected);
      assert.equal(
        closed.get('sB_old')?.some((c) => c.code === WS_CLOSE_CODES.SESSION_REPLACED),
        true,
        'Old socket must be closed with SESSION_REPLACED',
      );

      // Delayed old socket close arrives
      rm.detachSocket('sB_old', false);
      // Alice disconnects; Bob is still online -> room must survive past 25s grace!
      rm.detachSocket('sA', false);
      clock.advance(GAME_CONSTANTS.EMPTY_ROOM_GRACE_MS + 1000);
      assert.equal(rm.hasRoom(created.roomCode), true, 'Online reconnected player must keep room alive');
      const bobState = latestState.get('sB_new');
      assert(bobState);
      assert.equal(
        bobState.players.find((p) => p.id === joined.playerId)?.connected,
        true,
        'Reconnected player must remain connected after stale close',
      );
      rm.detachSocket('sB_new', true);
    }

    // 4. P0-03: Offline lobby seat pruned on startMatch; match_end host leave transfers host to online human
    {
      const { rm, latestState, errors } = createHarness();
      const created = rm.createRoom('sHost', 'Host');
      assert(created);
      const joined = rm.joinRoom(created.roomCode, 'sGuest', 'Guest');
      assert(joined);

      // Guest drops offline in lobby; Host tries to startMatch -> offline seat pruned -> cannot start with 1 online tank
      rm.detachSocket('sGuest', false);
      rm.startMatch('sHost');
      assert.equal(latestState.get('sHost')?.phase, 'lobby', 'Cannot start match with only 1 online human and 1 offline ghost');
      assert((errors.get('sHost')?.length ?? 0) > 0);

      // Re-join Guest2, verify match_end host transfer
      const joined2 = rm.joinRoom(created.roomCode, 'sGuest2', 'Guest2');
      assert(joined2);
      rm.setRosterReady('sGuest2', true);
      rm.startMatch('sHost');
      assert.equal(latestState.get('sHost')?.phase, 'prep');
      // returnToLobby must be blocked during prep
      rm.returnToLobby('sHost');
      assert.equal(latestState.get('sHost')?.phase, 'prep', 'returnToLobby must be blocked outside match_end');

      // Force match_end phase to test host transfer on explicit leave
      const internalRoom = (rm as unknown as { rooms: Map<string, { phase: string }> }).rooms.get(created.roomCode)!;
      internalRoom.phase = 'match_end';
      rm.detachSocket('sHost', true);

      const guest2State = latestState.get('sGuest2');
      assert(guest2State);
      assert.equal(
        guest2State.players.find((p) => p.id === joined2.playerId)?.isHost,
        true,
        'Online human must inherit host when host leaves in match_end',
      );

      // New host returns room to lobby cleanly
      rm.returnToLobby('sGuest2');
      assert.equal(latestState.get('sGuest2')?.phase, 'lobby', 'New host must be able to return to lobby');
      assert.equal(
        latestState.get('sGuest2')?.players.length,
        1,
        'Departed host must be pruned when returning to lobby',
      );
      rm.detachSocket('sGuest2', true);
    }

    // 5. P1-12: Strict input validation (no float truncation, no string coercion, integer teamId, boolean ready)
    {
      const { rm, latestState, errors, rateTracker, transport } = createHarness();
      const created = rm.createQuickSoloRoom('s1', 'Validator', 1, 'team');
      assert(created);

      // Non-integer teamId must be rejected
      handleRawWsMessage(
        rm,
        transport,
        rateTracker,
        's1',
        JSON.stringify({ type: 'room:setTeam', targetId: created.playerId, teamId: 0.5 }),
      );
      assert((errors.get('s1')?.length ?? 0) >= 1, 'Float teamId must be rejected');

      rm.startMatch('s1');
      const before = latestState.get('s1')?.selfPrivate?.attributes;
      assert(before);

      // Float & string attributes must be rejected without mutating build
      handleRawWsMessage(
        rm,
        transport,
        rateTracker,
        's1',
        JSON.stringify({
          type: 'prep:updateBuild',
          attributes: { firepower: 4.8, ballistics: '3', fireRate: 0, mobility: 0, armor: 0, tactics: 0 },
          strategy: DEFAULT_STRATEGY(),
        }),
      );
      assert.deepEqual(
        latestState.get('s1')?.selfPrivate?.attributes,
        before,
        'Invalid attribute types must not mutate state',
      );

      // Non-boolean ready must be rejected
      handleRawWsMessage(
        rm,
        transport,
        rateTracker,
        's1',
        JSON.stringify({ type: 'prep:setReady', ready: 'yes' }),
      );
      assert.equal(
        latestState.get('s1')?.players.find((p) => p.id === created.playerId)?.ready,
        false,
        'Non-boolean ready must be rejected',
      );

      // Dark-card check: opponent cannot see private build in prep
      const created2 = rm.createRoom('pA', 'PA');
      assert(created2);
      const joined2 = rm.joinRoom(created2.roomCode, 'pB', 'PB');
      assert(joined2);
      rm.setRosterReady('pB', true);
      rm.startMatch('pA');
      rm.updateBuild('pA', { ...DEFAULT_ATTRIBUTES(), firepower: 7, armor: 3 }, DEFAULT_STRATEGY());
      const pbView = latestState.get('pB');
      const paPublicInPbView = pbView?.players.find((p) => p.id === created2.playerId);
      assert.equal(paPublicInPbView?.revealedBuild, undefined, 'Alive opponent build must stay hidden');
      assert.equal(
        JSON.stringify(pbView).includes(latestState.get('pA')!.selfPrivate!.reconnectToken),
        false,
        'Reconnect token must never appear in another player payload',
      );

      rm.detachSocket('s1', true);
      rm.detachSocket('pA', true);
      rm.detachSocket('pB', true);
    }

    // ------------------------------------------------------------------
    // 5. Bot Prep Allocation: 4-tier AI difficulty economy contrast + no single-stat 9-10 dump on R1
    // ------------------------------------------------------------------
    {
      const { rm } = createHarness();
      const created = rm.createRoom('bot_check', 'Host');
      assert(created);
      rm.updateConfig('bot_check', { aiDifficulty: 'medium' });
      for (let i = 0; i < 5; i++) rm.addBot('bot_check');
      rm.startMatch('bot_check');

      const roomsMap = (rm as unknown as { rooms: Map<string, { players: Array<{ isBot: boolean; attributes: Record<string, number> }> }> }).rooms;
      const roomObj = roomsMap.get(created.roomCode);
      assert(roomObj);
      const bots = roomObj.players.filter((p) => p.isBot);
      assert.equal(bots.length, 5);
      for (const bot of bots) {
        const vals = Object.values(bot.attributes);
        const spent = computeBuildPointCost(bot.attributes as unknown as ReturnType<typeof DEFAULT_ATTRIBUTES>);
        const maxSingle = Math.max(...vals);
        assert(
          spent >= 10 && spent <= GAME_CONSTANTS.OPENING_POINTS,
          `Pro R1 bot must spend opening budget properly under tiered cost (spent ${spent})`,
        );
        assert(
          maxSingle <= 8,
          `Round 1 bot must not dump 9-10 points into one stat (got ${JSON.stringify(bot.attributes)})`,
        );
      }
      rm.detachSocket('bot_check', true);

      // HoF bot must invest solidly on R1 (no 0-pt naked opening!) and never dump 9-10 into one stat on R1
      const { rm: rmHof } = createHarness();
      const createdHof = rmHof.createRoom('hof_host', 'HoFHost');
      assert(createdHof);
      rmHof.updateConfig('hof_host', { aiDifficulty: 'xhigh' });
      rmHof.addBot('hof_host');
      rmHof.startMatch('hof_host');
      const hofRoom = (rmHof as unknown as { rooms: Map<string, { players: Array<{ isBot: boolean; attributes: Record<string, number>; totalPointsEarned: number }> }> }).rooms.get(createdHof.roomCode)!;
      const hofBot = hofRoom.players.find((p) => p.isBot)!;
      const hofSpent = computeBuildPointCost(hofBot.attributes as unknown as ReturnType<typeof DEFAULT_ATTRIBUTES>);
      assert(
        hofSpent >= 9,
        `HoF bot must spend solidly on R1 instead of naked 0-pt opening (spent ${hofSpent}/${hofBot.totalPointsEarned})`,
      );
      assert(
        Math.max(...Object.values(hofBot.attributes)) <= 8,
        'HoF bot must not dump 9+ into a single stat on R1',
      );
      rmHof.detachSocket('hof_host', true);
    }

    // ------------------------------------------------------------------
    // 6. v2 Economy, 4-Team Expansion Auto-Balance, 45s Prep, Interest Lock, Streaks & MVP/SVP
    // ------------------------------------------------------------------
    {
      // Archetype sorted-key regression check
      assert.equal(
        generate2KArchetype({ ...DEFAULT_ATTRIBUTES(), mobility: 6, precision: 6 }),
        '灵动稳射游侠',
        'mobility+precision dual archetype key must match sorted lookup',
      );

      // Pure formula verification
      assert.equal(GAME_CONSTANTS.OPENING_POINTS, 12);
      assert.equal(computeRoundHpLoss(1, 1), 0);
      assert.equal(computeRoundHpLoss(1, 2), 3);
      assert.equal(computeRoundHpLoss(1, 8), 9);
      assert.equal(computeRoundHpLoss(4, 2), 6);
      assert.equal(computeRoundHpLoss(7, 3), 13);
      assert.equal(computeRoundHpLoss(10, 2), 14);
      assert.equal(computeInterestPoints(5), 0);
      assert.equal(computeInterestPoints(6), 1);
      assert.equal(computeInterestPoints(12), 2);
      assert.equal(computeInterestPoints(18), 3);
      assert.equal(computeInterestPoints(40), 3, 'Short-cycle interest must cap at +3 (18 pts)');
      assert.equal(computeBuildPointCost({ ...DEFAULT_ATTRIBUTES(), firepower: 3 }), 3);
      assert.equal(computeBuildPointCost({ ...DEFAULT_ATTRIBUTES(), firepower: 6 }), 9);
      assert.equal(computeBuildPointCost({ ...DEFAULT_ATTRIBUTES(), firepower: 9 }), 18);
      assert.equal(countHofLines({ ...DEFAULT_ATTRIBUTES(), firepower: 9, armor: 9 }), 2);
      assert.equal(computeStreakBonus(1), 0);
      assert.equal(computeStreakBonus(2), 1);
      assert.equal(computeStreakBonus(4), 2);
      assert.equal(computeStreakBonus(6), 3);
      assert.equal(computeRoundScore(2, 1, 3), 13.5);

      // 8 players FFA -> 2-team -> 4-team expansion must auto-rebalance into 2/2/2/2 (not 4/4/0/0!)
      const { rm, latestState } = createHarness();
      const created = rm.createRoom('s4t', 'Commander');
      assert(created);
      for (let i = 0; i < 7; i++) rm.addBot('s4t');
      rm.updateConfig('s4t', { mode: 'team' }); // default 2 teams -> 4/4
      rm.updateConfig('s4t', { teamCount: 4, prepDurationSec: 45, aiDifficulty: 'ultra' });
      const stLobby = latestState.get('s4t')!;
      assert.equal(stLobby.config.teamCount, 4);
      assert.equal(stLobby.config.prepDurationSec, 45);
      assert.equal(stLobby.config.aiDifficulty, 'ultra');
      assert.equal(stLobby.teams.length, 4);
      assert.equal(stLobby.players.length, 8);
      for (let tid = 0; tid < 4; tid++) {
        assert.equal(
          stLobby.players.filter((p) => p.teamId === tid).length,
          2,
          `Expanding 2->4 teams with 8 players must populate team ${tid} with 2 players`,
        );
      }

      // Start match, leave 12 unspent points (+2 short-cycle locked interest), enter battle, finish battle -> verify interest + MVP/SVP
      rm.startMatch('s4t');
      assert.equal(latestState.get('s4t')?.selfPrivate?.availablePoints, 12);
      assert.equal(latestState.get('s4t')?.selfPrivate?.lockedInterestPoints, 2);

      rm.setReady('s4t', true);
      clock.advance(3100);
      assert.equal(latestState.get('s4t')?.phase, 'battle');
      assert.equal(latestState.get('s4t')?.selfPrivate?.lockedInterestPoints, 2);

      // Advance in 250ms steps until battle settles into round_end (don't overshoot into Round 2!)
      for (let step = 0; step < 360 && latestState.get('s4t')?.phase === 'battle'; step++) {
        clock.advance(250);
      }
      const summaryState = latestState.get('s4t')!;
      assert.equal(summaryState.phase, 'round_end', 'Battle must settle into round_end');
      const summary = summaryState.lastRoundSummary!;
      assert(summary.mvp, 'RoundSummary must award winning-side MVP');
      assert(summary.svp, 'RoundSummary must award losing-side SVP');
      assert.equal(summary.mvp.bonusPoints, 2);
      assert.equal(summary.svp.bonusPoints, 1);
      // Verify team-level shared arithmetic is 100% consistent (no individual interest leaked into shared row)
      for (const pl of summary.placements) {
        assert.equal(pl.pointsInterest, 0, 'Team shared placement row must not mix individual interest');
        assert.equal(
          pl.pointsBase + pl.pointsStreak + pl.pointsCapture + pl.pointsKill,
          pl.pointsTotalGained,
          'Team shared placement breakdown must sum exactly to pointsTotalGained',
        );
      }
      // Verify host received locked +1 interest in memberBreakdowns
      const allMembers = summary.placements.flatMap((pl) => pl.memberBreakdowns ?? []);
      const hostBd = allMembers.find((m) => m.playerId === created.playerId);
      assert(hostBd, 'Team mode must include per-member breakdown');
      assert.equal(hostBd.pointsInterest, 2, 'Host must receive locked +2 short-cycle interest on round settlement');
      assert(summaryState.selfRoundAttribution, 'Host must receive private round attribution');

      rm.detachSocket('s4t', true);
    }

    // ------------------------------------------------------------------
    // 7. P0+P1 Regression: Max-2 HoF Cap, Atomic Respec Draft & Hidden Build Privacy
    // ------------------------------------------------------------------
    {
      const { rm, latestState, errors } = createHarness();
      const created = rm.createRoom('p1_host', 'HostA');
      assert(created);
      const joined = rm.joinRoom(created.roomCode, 'p1_guest', 'GuestB');
      assert(joined);
      rm.setRosterReady('p1_guest', true);
      rm.startMatch('p1_host');

      const roomsMap = (rm as unknown as {
        rooms: Map<string, { players: Array<{ id: string; totalPointsEarned: number; respecCoupons: number; aliveInMatch: boolean }> }>;
      }).rooms;
      const rObj = roomsMap.get(created.roomCode)!;
      const hostInternal = rObj.players.find((p) => p.id === created.playerId)!;
      hostInternal.totalPointsEarned = 80;
      hostInternal.respecCoupons = 1;

      // Reject 3 HoF lines (> MAX_HOF_LINES = 2)
      errors.set('p1_host', []);
      rm.updateBuild(
        'p1_host',
        { ...DEFAULT_ATTRIBUTES(), firepower: 9, armor: 9, ballistics: 9 },
        DEFAULT_STRATEGY(),
        1,
        'hof3_reject',
      );
      assert(
        (errors.get('p1_host') ?? []).some((msg) => msg.includes('最多同时激活 2')),
        'Must reject 3 HoF lines',
      );

      // Accept 2 HoF lines (firepower 9 + armor 9 = 36 pts)
      rm.updateBuild(
        'p1_host',
        { ...DEFAULT_ATTRIBUTES(), firepower: 9, armor: 9 },
        DEFAULT_STRATEGY(),
        1,
        'hof2_ok',
      );
      assert.equal(latestState.get('p1_host')?.selfPrivate?.attributes.firepower, 9);
      const guestViewOfHost = latestState.get('p1_guest')?.players.find((p) => p.id === created.playerId);
      assert.equal(guestViewOfHost?.revealedBuild, undefined, 'Hidden build must never leak to alive rival');

      // Atomic respec draft commit: swap to precision 9 + mobility 6 in one op and deduct 1 coupon
      rm.commitRespecDraft(
        'p1_host',
        { ...DEFAULT_ATTRIBUTES(), precision: 9, mobility: 6 },
        DEFAULT_STRATEGY(),
        1,
        'draft_ok',
      );
      assert.equal(latestState.get('p1_host')?.selfPrivate?.respecCoupons, 0, 'Atomic respec must deduct 1 coupon');
      assert.equal(latestState.get('p1_host')?.selfPrivate?.attributes.precision, 9);
      assert.equal(latestState.get('p1_host')?.selfPrivate?.attributes.firepower, 0);

      rm.detachSocket('p1_host', true);
      rm.detachSocket('p1_guest', true);
    }

    // ------------------------------------------------------------------
    // 8. v1.2.0 Next-Arena Preview Consistency, Anti-Repeat Rules & Quick Rematch Vote
    // ------------------------------------------------------------------
    {
      const { rm, latestState } = createHarness();
      const created = rm.createRoom('rm_host', 'HostR');
      assert(created);
      const joined = rm.joinRoom(created.roomCode, 'rm_guest', 'GuestR');
      assert(joined);
      rm.setRosterReady('rm_guest', true);
      rm.startMatch('rm_host');

      // 8a. R1 prep announces nextArena; reconnect & early ready keep identical mazeId in battle
      const prepState = latestState.get('rm_host')!;
      assert.equal(prepState.phase, 'prep');
      assert(prepState.nextArena, 'Prep phase must publish nextArena preview');
      const announcedMazeId = prepState.nextArena.mazeId;
      assert.equal(prepState.nextArena.announcedForRound, 1);

      // Update host's BrainStrategy so we can verify Quick Rematch preserves it later
      const customStrategy = {
        ...DEFAULT_STRATEGY(),
        primaryGoal: 'hunt' as const,
        engageStance: 'rush' as const,
      };
      rm.updateBuild(
        'rm_host',
        { ...DEFAULT_ATTRIBUTES(), firepower: 3, armor: 3 },
        customStrategy,
        1,
        'set_custom_strat',
      );

      // Reconnect guest mid-prep and verify preview does NOT change
      const guestToken = latestState.get('rm_guest')!.selfPrivate!.reconnectToken;
      rm.detachSocket('rm_guest', false);
      rm.joinRoom(created.roomCode, 'rm_guest_2', 'GuestR', joined.playerId, guestToken);
      assert.equal(
        latestState.get('rm_guest_2')?.nextArena?.mazeId,
        announcedMazeId,
        'Reconnecting in prep must keep the exact same nextArena',
      );

      // Both ready -> enters battle on the EXACT announced mazeId
      rm.setReady('rm_host', true, 1, latestState.get('rm_host')!.selfPrivate!.buildVersion);
      rm.setReady('rm_guest_2', true, 1, latestState.get('rm_guest_2')!.selfPrivate!.buildVersion);
      clock.advance(3100);
      const battleState = latestState.get('rm_host')!;
      assert.equal(battleState.phase, 'battle');
      assert.equal(
        battleState.currentMazeId,
        announcedMazeId,
        'Battle mazeId must 100% match pre-announced nextArena.mazeId',
      );

      // 8b. Multiplayer Quick Rematch Vote in match_end
      const roomsMap = (rm as unknown as {
        rooms: Map<
          string,
          {
            phase: string;
            round: number;
            pendingMatchOver: boolean;
            champion?: RoomStatePayload['champion'];
            players: Array<{ id: string; commanderHp: number; aliveInMatch: boolean; rematchReady: boolean }>;
          }
        >;
      }).rooms;
      const rObj = roomsMap.get(created.roomCode)!;
      rObj.phase = 'match_end';
      rObj.champion = { isTeam: false, id: created.playerId, name: 'HostR', color: '#E11D48' };
      rObj.players.forEach((p) => {
        p.rematchReady = false;
      });

      // Only host votes -> stays in match_end with 1/2
      rm.voteRematch('rm_host', true);
      assert.equal(latestState.get('rm_host')?.phase, 'match_end', '1/2 vote must wait for second human');
      assert.equal(
        latestState.get('rm_host')?.players.find((p) => p.id === created.playerId)?.rematchReady,
        true,
      );

      // Second human votes -> immediately starts fresh R1 prep preserving host strategy & resetting build
      rm.voteRematch('rm_guest_2', true);
      const rematchPrep = latestState.get('rm_host')!;
      assert.equal(rematchPrep.phase, 'prep', '2/2 vote must immediately enter R1 prep');
      assert.equal(rematchPrep.round, 1, 'Rematch must reset round to 1');
      assert(rematchPrep.nextArena, 'Rematch R1 prep must announce nextArena');
      assert.equal(
        rematchPrep.selfPrivate?.attributes.firepower,
        0,
        'Rematch must reset attributes to 0',
      );
      assert.equal(
        rematchPrep.selfPrivate?.availablePoints,
        GAME_CONSTANTS.OPENING_POINTS,
        'Rematch must reset opening points',
      );
      assert.equal(
        rematchPrep.selfPrivate?.strategy.engageStance,
        'rush',
        'Rematch must preserve human BrainStrategy preference',
      );

      rm.detachSocket('rm_host', true);
      rm.detachSocket('rm_guest_2', true);
    }

    // ------------------------------------------------------------------
    // 9. v1.3.0 Turbo Mode, battle:private 1x Shared Broadcast & Round Tactical Modules
    // ------------------------------------------------------------------
    {
      const latestState = new Map<string, RoomStatePayload>();
      const rawSends: Array<{ socketId: string; raw: string }> = [];
      const privateSends: Array<{ socketId: string; state: BattlePrivateState }> = [];
      const errors = new Map<string, string[]>();

      const rm = new RoomManager(
        {
          sendRoomState(socketId, payload) {
            latestState.set(socketId, payload);
          },
          sendBattleSnapshot() {
            throw new Error('Should use sendRaw for shared 30Hz public snapshot when sendRaw is provided');
          },
          sendBattlePrivate(socketId, state) {
            privateSends.push({ socketId, state });
          },
          sendRaw(socketId, rawJson) {
            rawSends.push({ socketId, raw: rawJson });
          },
          sendError(socketId, msg) {
            const list = errors.get(socketId) ?? [];
            list.push(msg);
            errors.set(socketId, list);
          },
        },
        { launchAnimMs: 0 },
      );

      // 9a. Quick Solo Turbo Mode starts with 60 HP, 15 opening points, NO modules on R1
      const solo = rm.createQuickSoloRoom('t_host', 'TurboHost', 3, 'ffa', undefined, 'turbo');
      assert(solo);
      rm.startMatch('t_host');
      const r1State = latestState.get('t_host')!;
      assert.equal(r1State.config.pace, 'turbo');
      assert.equal(r1State.players[0].commanderHp, PACE_PRESETS.turbo.commanderStartHp);
      assert.equal(r1State.selfPrivate?.availablePoints, PACE_PRESETS.turbo.openingPoints);
      assert.equal(r1State.selfPrivate?.offeredModules, undefined, 'R1 must not offer tactical modules');

      // 9b. Multiplayer shared 1x JSON broadcast + differential battle:private
      const multi = rm.createRoom('m_h1', 'Human1');
      assert(multi);
      const m2 = rm.joinRoom(multi.roomCode, 'm_h2', 'Human2');
      assert(m2);
      rm.updateConfig('m_h1', { pace: 'turbo' });
      rm.setRosterReady('m_h2', true);
      rm.startMatch('m_h1');
      rm.setReady('m_h1', true, 1, latestState.get('m_h1')!.selfPrivate!.buildVersion);
      rm.setReady('m_h2', true, 1, latestState.get('m_h2')!.selfPrivate!.buildVersion);
      clock.advance(3100);
      assert.equal(latestState.get('m_h1')?.phase, 'battle');

      rawSends.length = 0;
      privateSends.length = 0;
      clock.advance(340);
      assert(rawSends.length >= 16, `Expected >=16 raw snapshot sends across 2 humans, got ${rawSends.length}`);
      assert.equal(rawSends[0].raw, rawSends[1].raw, 'All human recipients must receive identical serialized public snapshot');
      assert(!rawSends[0].raw.includes('selfIntentHint'), '30Hz public snapshot must not contain private selfIntentHint');
      assert(!rawSends[0].raw.includes('selfDeathRecap'), '30Hz public snapshot must not contain private selfDeathRecap');
      assert(privateSends.length < rawSends.length, 'battle:private must be differential and sparser than 30Hz snapshots');

      // 9c. Underdog check resists fake-underdog banking (uses cumulative totalPointsEarned, NOT unspent)
      const standings = [
        { id: 'leader', commanderHp: 60, totalPointsEarned: 24 },
        { id: 'mid', commanderHp: 56, totalPointsEarned: 22 },
        { id: 'trail', commanderHp: 38, totalPointsEarned: 16 },
      ];
      assert.equal(isUnderdogForModules('leader', standings), false);
      assert.equal(isUnderdogForModules('trail', standings), true);

      // 9d. R2+ Tactical Module offer, selection validation, reconnect persistence
      const internal = rm as unknown as {
        rooms: Map<string, { round: number; phase: string; players: Array<{ id: string; commanderHp: number; totalPointsEarned: number }> }>;
        enterPrepPhase: (r: unknown) => void;
      };
      const mRoom = internal.rooms.get(multi.roomCode)!;
      mRoom.players[0].commanderHp = 60;
      mRoom.players[0].totalPointsEarned = 26;
      mRoom.players[1].commanderHp = 35;
      mRoom.players[1].totalPointsEarned = 18;
      internal.enterPrepPhase(mRoom);
      const h1R2 = latestState.get('m_h1')!.selfPrivate!;
      const h2R2 = latestState.get('m_h2')!.selfPrivate!;
      assert.equal(h1R2.offeredModules?.length, 2, 'Leader gets 2 module choices in R2');
      assert.equal(h1R2.isUnderdogOffer, false);
      assert.equal(h2R2.offeredModules?.length, 3, 'Trailing player gets 3 module choices in R2');
      assert.equal(h2R2.isUnderdogOffer, true);

      const pickMod = h2R2.offeredModules![2];
      rm.selectTacticalModule('m_h2', pickMod, 2);
      assert.equal(latestState.get('m_h2')!.selfPrivate?.selectedModule, pickMod);
      rm.selectTacticalModule('m_h1', 'non_existent_mod', 2);
      assert((errors.get('m_h1')?.length ?? 0) >= 1, 'Invalid module selection must emit error');

      const h2Token = h2R2.reconnectToken;
      rm.detachSocket('m_h2', false);
      rm.joinRoom(multi.roomCode, 'm_h2_re', 'Human2', m2.playerId, h2Token);
      assert.deepEqual(latestState.get('m_h2_re')!.selfPrivate?.offeredModules, h2R2.offeredModules);
      assert.equal(latestState.get('m_h2_re')!.selfPrivate?.selectedModule, pickMod);

      rm.detachSocket('t_host', true);
      rm.detachSocket('m_h1', true);
      rm.detachSocket('m_h2_re', true);
    }

    // ------------------------------------------------------------------
    // 10. v1.4.0 Commander Orders, Horn Rate-Limiting, Fun Awards & Session Series
    // ------------------------------------------------------------------
    {
      const latestState = new Map<string, RoomStatePayload>();
      const rawMessages: Array<{ socketId: string; raw: string }> = [];
      const errors = new Map<string, string[]>();

      const rm = new RoomManager(
        {
          sendRoomState(socketId, payload) {
            latestState.set(socketId, payload);
          },
          sendBattleSnapshot() {},
          sendBattlePrivate() {},
          sendRaw(socketId, rawJson) {
            rawMessages.push({ socketId, raw: rawJson });
          },
          sendError(socketId, msg) {
            const list = errors.get(socketId) ?? [];
            list.push(msg);
            errors.set(socketId, list);
          },
        },
        { launchAnimMs: 0 },
      );

      const created = rm.createRoom('v14_h', 'Host14');
      assert(created);
      const joined = rm.joinRoom(created.roomCode, 'v14_g', 'Guest14');
      assert(joined);

      // 10a. Lobby toggle allowManualCommanderOrder & prep selection
      rm.updateConfig('v14_h', { allowManualCommanderOrder: true });
      rm.setRosterReady('v14_g', true);
      rm.startMatch('v14_h');
      const prepH = latestState.get('v14_h')!;
      assert.equal(
        prepH.selfPrivate?.commanderOrder?.orderId,
        'emergency_retreat',
        'R1 must default to emergency_retreat',
      );
      rm.setCommanderOrder('v14_h', 'focus_fire', false, 1);
      assert.equal(latestState.get('v14_h')!.selfPrivate?.commanderOrder?.orderId, 'focus_fire');
      assert.equal(latestState.get('v14_h')!.selfPrivate?.commanderOrder?.autoTrigger, false);

      // Enter battle & test manual order + horn rate-limiting
      rm.setReady('v14_h', true, 1, latestState.get('v14_h')!.selfPrivate!.buildVersion);
      rm.setReady('v14_g', true, 1, latestState.get('v14_g')!.selfPrivate!.buildVersion);
      clock.advance(3100);
      assert.equal(latestState.get('v14_h')?.phase, 'battle');

      rm.triggerCommanderOrder('v14_h');
      const errsBefore = errors.get('v14_h')?.length ?? 0;
      rm.triggerCommanderOrder('v14_h'); // second call in same round rejected
      assert((errors.get('v14_h')?.length ?? 0) > errsBefore, 'Second order trigger in same round must error');

      rawMessages.length = 0;
      rm.triggerBattleHorn('v14_h', true);
      const hornMsgs1 = rawMessages.filter((m) => m.raw.includes('"type":"battle:horn"'));
      assert.equal(hornMsgs1.length, 2, 'Horn must broadcast 1x to each connected human');
      assert(hornMsgs1[0].raw.includes('"variant":"double"'), 'Double tap while alive emits double horn');

      // Immediate second horn within 1.5s cooldown must be silently rate-limited
      rawMessages.length = 0;
      rm.triggerBattleHorn('v14_h', false);
      assert.equal(
        rawMessages.filter((m) => m.raw.includes('"type":"battle:horn"')).length,
        0,
        'Horn within 1.5s cooldown must be dropped',
      );

      // 10b. Fun Awards + Session Series persistence across Rematch and ReturnToLobby + Host Reset
      const internal = rm as unknown as {
        rooms: Map<
          string,
          {
            phase: string;
            pendingMatchOver: boolean;
            champion?: RoomStatePayload['champion'];
            players: Array<{
              id: string;
              killsTotal: number;
              capturesTotal: number;
              wallsBrokenTotal: number;
              lowHpClutchTotal: number;
              multiBounceKillsTotal: number;
            }>;
          }
        >;
        advanceFromRoundEnd: (r: unknown) => void;
      };
      const roomObj = internal.rooms.get(created.roomCode)!;
      roomObj.phase = 'round_end';
      roomObj.pendingMatchOver = true;
      roomObj.champion = { isTeam: false, id: created.playerId, name: 'Host14', color: '#E11D48' };
      roomObj.players[0].killsTotal = 5;
      roomObj.players[0].lowHpClutchTotal = 2;
      roomObj.players[1].capturesTotal = 6;
      roomObj.players[1].wallsBrokenTotal = 4;
      internal.advanceFromRoundEnd(roomObj);

      const end1 = latestState.get('v14_h')!;
      assert.equal(end1.phase, 'match_end');
      assert((end1.matchAwards?.length ?? 0) >= 2 && (end1.matchAwards?.length ?? 0) <= 3);
      assert.equal(end1.series?.matchCount, 1);

      // Rematch & finish a 2nd match -> seriesCount becomes 2, persists across returnToLobby, resets on host resetSeries
      rm.voteRematch('v14_h', true);
      rm.voteRematch('v14_g', true);
      assert.equal(latestState.get('v14_h')?.phase, 'prep');
      assert.equal(latestState.get('v14_h')?.series?.matchCount, 1, 'Series must persist into rematch');

      roomObj.phase = 'round_end';
      roomObj.pendingMatchOver = true;
      roomObj.champion = { isTeam: false, id: joined.playerId, name: 'Guest14', color: '#2563EB' };
      internal.advanceFromRoundEnd(roomObj);
      assert.equal(latestState.get('v14_h')?.series?.matchCount, 2);

      rm.returnToLobby('v14_h');
      assert.equal(latestState.get('v14_h')?.phase, 'lobby');
      assert.equal(latestState.get('v14_h')?.series?.matchCount, 2, 'Series must persist across returnToLobby');

      rm.resetSeries('v14_g'); // non-host ignored
      assert.equal(latestState.get('v14_h')?.series?.matchCount, 2);
      rm.resetSeries('v14_h'); // host resets
      assert.equal(latestState.get('v14_h')?.series, undefined, 'Host resetSeries must clear session series');

      rm.detachSocket('v14_h', true);
      rm.detachSocket('v14_g', true);
    }

    // ------------------------------------------------------------------
    // Fixed series persist through the lobby until the next actual start.
    for (const length of [3, 5] as const) {
      let awards: string[] = [];
      const { rm, latestState, errors } = createHarness({
        onMatchSettled(events) { awards = events[0].awardIds; },
      });
      const created = rm.createRoom('s_host', 'Host')!;
      const guest = rm.joinRoom(created.roomCode, 's_guest', 'Guest')!;
      const state = () => latestState.get('s_host')!;
      rm.updateConfig('s_guest', { seriesLength: length });
      assert.equal(state().config.seriesLength ?? 0, 0);
      rm.updateConfig('s_host', { seriesLength: length });
      rm.addBot('s_host');
      rm.startMatch('s_host');
      assert.match(errors.get('s_host')!.at(-1)!, /两人混战/);
      const bot = state().players.find(p => p.isBot)!;
      rm.removeBot('s_host', bot.id);
      rm.setRosterReady('s_guest', true);
      rm.startMatch('s_host');
      const internal = rm as unknown as {
        rooms: Map<string, {
          phase: string; pendingMatchOver: boolean; champion?: RoomStatePayload['champion'];
          players: Array<{ wallsBrokenTotal: number; zoneControlSecTotal: number;
            multiBounceKillsTotal: number; lowHpClutchTotal: number }>;
        }>;
        advanceFromRoundEnd: (r: unknown) => void;
      };
      const room = internal.rooms.get(created.roomCode)!;
      const finish = (id: string) => {
        assert.equal(state().phase, 'prep');
        room.phase = 'round_end';
        room.pendingMatchOver = true;
        room.champion = { isTeam: false, id, name: 'Winner', color: '#123456' };
        internal.advanceFromRoundEnd(room);
        assert.equal(state().phase, 'match_end');
      };
      Object.assign(room.players[0], { wallsBrokenTotal: 3, zoneControlSecTotal: 12,
        multiBounceKillsTotal: 1, lowHpClutchTotal: 1 });
      finish(guest.playerId);
      assert((state().matchAwards?.length ?? 0) <= 3);
      for (const id of ['demolition_chief', 'zone_landlord', 'ricochet_phd', 'medical_miracle']) {
        assert.equal(awards.filter(a => a === id).length, 1);
      }
      for (let wins = 1; wins <= Math.ceil(length / 2); wins++) {
        assert.equal(state().series?.winnerKey, undefined);
        rm.voteRematch('s_host', true);
        rm.voteRematch('s_guest', true);
        assert.equal(state().series?.matchCount, wins);
        finish(created.playerId);
      }
      assert.equal(state().series?.winnerKey, created.playerId);
      rm.returnToLobby('s_host');
      assert.equal(state().series?.winnerKey, created.playerId);
      rm.setRosterReady('s_guest', true);
      rm.startMatch('s_host');
      assert.equal(state().series, undefined);
      finish(created.playerId);
      rm.returnToLobby('s_host');
      rm.detachSocket('s_guest', true);
      rm.addBot('s_host');
      rm.startMatch('s_host');
      assert.equal(state().phase, 'prep');
      assert.equal(state().series, undefined, 'new opponent must reset fixed series');
      rm.detachSocket('s_host', true);
    }

    // 11. v1.5.0 Party Presets, Mutators Validation, One-Life, Mirror Opening, Chaos Arenas & Bounty
    // ------------------------------------------------------------------
    {
      const { rm, latestState } = createHarness();
      const created = rm.createRoom('v15_h', 'Host15');
      assert(created);
      rm.addBot('v15_h');
      rm.addBot('v15_h');
      rm.addBot('v15_h');

      // 11a. Preset switching & mutator conflict + max-2 sanitization
      rm.updateConfig('v15_h', { preset: 'party' });
      const partyLobby = latestState.get('v15_h')!;
      assert.equal(partyLobby.config.preset, 'party');
      assert.equal(partyLobby.config.pace, 'turbo');
      assert.deepEqual(partyLobby.config.mutators, ['bounty_hunt', 'supply_fiesta']);

      // Conflicting pair (one_life + bounty_hunt + mirror_opening) must sanitize to <=2 non-conflicting
      rm.updateConfig('v15_h', { mutators: ['one_life', 'bounty_hunt', 'mirror_opening', 'rapid_poison'] });
      const sanitizedLobby = latestState.get('v15_h')!;
      assert.deepEqual(
        sanitizedLobby.config.mutators,
        ['one_life', 'rapid_poison'],
        'Conflicting mutators must be stripped and capped at 2',
      );
      assert.equal(sanitizedLobby.players[0].commanderHp, 1, 'one_life must set starting HP to 1');
      assert.equal(sanitizedLobby.players[0].totalPointsEarned, 24, 'one_life must grant 24 opening points');

      // 11b. Mirror Opening + Tactical Night + Chaos Arenas check
      rm.updateConfig('v15_h', { mutators: ['mirror_opening', 'tactical_night'] });
      rm.startMatch('v15_h');
      const r1Mirror = latestState.get('v15_h')!;
      assert.equal(r1Mirror.mirrorOpeningLocked, true, 'mirror_opening R1 must lock attributes');
      assert.equal(r1Mirror.selfPrivate?.offeredModules?.length, 3, 'tactical_night must offer 3 modules in R1');

      // 11c. Leader Bounty only triggers at R4+ with >=4 alive FFA players when bounty_hunt is ON
      const internal = rm as unknown as {
        rooms: Map<
          string,
          {
            round: number;
            config: { mutators?: string[] };
            players: Array<{ id: string; commanderHp: number; totalPointsEarned: number; winStreak: number; aliveInMatch: boolean }>;
          }
        >;
        enterPrepPhase: (r: unknown) => void;
      };
      const r15 = internal.rooms.get(created.roomCode)!;
      r15.config.mutators = ['bounty_hunt'];
      r15.round = 3; // next enterPrepPhase becomes R4
      r15.players[0].commanderHp = 60;
      r15.players[0].totalPointsEarned = 36;
      r15.players[0].winStreak = 3;
      r15.players[1].commanderHp = 34;
      r15.players[1].totalPointsEarned = 20;
      r15.players[2].commanderHp = 32;
      r15.players[2].totalPointsEarned = 18;
      r15.players[3].commanderHp = 30;
      r15.players[3].totalPointsEarned = 18;
      internal.enterPrepPhase(r15);
      assert.equal(
        latestState.get('v15_h')?.activeBounty?.targetId,
        r15.players[0].id,
        'R4 with 4 alive FFA players and clear lead must assign activeBounty',
      );

      // Final 2 duel -> bounty MUST turn off automatically
      r15.players[2].aliveInMatch = false;
      r15.players[3].aliveInMatch = false;
      internal.enterPrepPhase(r15);
      assert.equal(
        latestState.get('v15_h')?.activeBounty,
        undefined,
        'Leader bounty must turn off once <=2 factions remain',
      );

      rm.detachSocket('v15_h', true);
    }

    // 12. v2.0.1 P0 Regression Tests: S1 battle snapshot fog-of-war, F1 multiplayer roster gate,
    //     F2 full prep-lock enforcement & F3 settled round_end interest accuracy
    {
      const p0States = new Map<string, RoomStatePayload>();
      const p0Snaps = new Map<string, BattleSnapshot>();
      const p0Privates = new Map<string, BattlePrivateState>();
      const p0Rm = new RoomManager(
        {
          sendRoomState(socketId, payload) {
            p0States.set(socketId, payload);
          },
          sendBattleSnapshot(socketId, snapshot) {
            p0Snaps.set(socketId, snapshot);
          },
          sendBattlePrivate(socketId, state) {
            p0Privates.set(socketId, state);
          },
          sendError() {},
        },
        { launchAnimMs: 0 },
      );
      const created = p0Rm.createRoom('p0_host', 'HostA');
      assert(created);
      const joined = p0Rm.joinRoom(created.roomCode, 'p0_guest', 'GuestB');
      assert(joined);

      // F1: Multiplayer startMatch MUST be rejected even while still in 'settings' if GuestB has not confirmed rosterReady
      p0Rm.startMatch('p0_host');
      assert.equal(
        p0States.get('p0_host')?.phase,
        'lobby',
        'F1: Multiplayer startMatch from settings must be rejected until other humans confirm rosterReady',
      );
      assert.equal(
        p0States.get('p0_host')?.lobbyStep,
        'roster',
        'F1: Attempting startMatch from settings should guide room to roster step',
      );

      // Guest confirms rosterReady -> now startMatch succeeds
      p0Rm.setRosterReady('p0_guest', true);
      p0Rm.startMatch('p0_host');
      assert.equal(p0States.get('p0_host')?.phase, 'prep');

      // Player B invests Armor 6 + Firepower 3 (total 12 pts -> maxHp=190) and Player A invests FireRate 6 (maxAmmo=5), leaves 3 pts (interest=0)
      const bAttrs = { ...DEFAULT_ATTRIBUTES(), armor: 6, firepower: 3 };
      const aAttrs = { ...DEFAULT_ATTRIBUTES(), fireRate: 6 };
      p0Rm.updateBuild('p0_guest', bAttrs, DEFAULT_STRATEGY(), 1, 'op_b_1');
      p0Rm.updateBuild('p0_host', aAttrs, DEFAULT_STRATEGY(), 1, 'op_a_1');

      // F2: Both ready -> prepFastStartLocked activates -> module & commander order & ready undo MUST ALL be rejected
      const aVer = p0States.get('p0_host')!.selfPrivate!.buildVersion;
      const bVer = p0States.get('p0_guest')!.selfPrivate!.buildVersion;
      p0Rm.setReady('p0_host', true, 1, aVer);
      p0Rm.setReady('p0_guest', true, 1, bVer);
      assert.equal(p0States.get('p0_host')?.prepFastStartLocked, true, 'F2: prep must lock once all humans ready');
      const orderBeforeLock = p0States.get('p0_host')?.selfPrivate?.commanderOrder?.orderId;
      p0Rm.setCommanderOrder('p0_host', 'focus_fire', false, 1);
      assert.equal(
        p0States.get('p0_host')?.selfPrivate?.commanderOrder?.orderId,
        orderBeforeLock,
        'F2: commander order change must be rejected after prepFastStartLocked',
      );
      p0Rm.setReady('p0_host', false, 1, aVer);
      assert.equal(
        p0States.get('p0_host')?.players.find((p) => p.id === created.playerId)?.ready,
        true,
        'F2: un-readying must be rejected after prepFastStartLocked',
      );

      // Advance 3.1s -> enters battle
      clock.advance(3100);
      assert.equal(p0States.get('p0_host')?.phase, 'battle');

      // S1: Public battle:snapshot MUST normalize all tank maxHp=100 & maxAmmo=100 (zero Armor/FireRate leak!)
      const pubSnapA = p0Snaps.get('p0_host');
      assert(pubSnapA, 'HostA must receive battle:snapshot');
      const enemyBinPub = pubSnapA.tanks.find((t) => t.id === joined.playerId);
      const selfAinPub = pubSnapA.tanks.find((t) => t.id === created.playerId);
      assert(enemyBinPub && selfAinPub);
      assert.equal(enemyBinPub.maxHp, 100, 'S1: enemy maxHp in public snapshot must be normalized to 100 (not 190)');
      assert.equal(enemyBinPub.hp, 100, 'S1: full-HP enemy in public snapshot must be normalized to 100');
      assert.equal(enemyBinPub.maxAmmo, 100, 'S1: enemy maxAmmo in public snapshot must be normalized to 100');
      assert.equal(selfAinPub.maxAmmo, 100, 'S1: public snapshot maxAmmo must be normalized to 100 (not 5)');

      // S1: Exact selfVitals arrive ONLY in each player's own battle:private
      const privB = p0Privates.get('p0_guest');
      const privA = p0Privates.get('p0_host');
      assert.equal(privB?.selfVitals?.maxHp, 190, 'S1: Player B own battle:private carries exact maxHp=190');
      assert.equal(privA?.selfVitals?.maxAmmo, 5, 'S1: Player A own battle:private carries exact maxAmmo=5');
      assert.equal(privA?.selfVitals?.maxHp, 100, 'S1: Player A battle:private must never contain Player B vitals');

      // F3: Finish battle cleanly -> verify round_end settledInterestPoints matches placement pointsInterest (NOT post-payout balance!)
      const internalP0 = p0Rm as unknown as {
        rooms: Map<
          string,
          {
            phase: string;
            sim: { finished: boolean; step: (dt: number) => void; flushVfx: () => void } | null;
          }
        >;
        finishBattle: (room: unknown) => void;
      };
      const p0Room = internalP0.rooms.get(created.roomCode)!;
      assert(p0Room.sim);
      let ticks = 0;
      while (!p0Room.sim.finished && ticks < 30 * 85) {
        p0Room.sim.step(1 / 30);
        p0Room.sim.flushVfx();
        ticks++;
      }
      internalP0.finishBattle(p0Room);
      const hostRoundEnd = p0States.get('p0_host');
      const guestRoundEnd = p0States.get('p0_guest');
      assert.equal(hostRoundEnd?.phase, 'round_end');
      const hostPl = hostRoundEnd?.lastRoundSummary?.placements.find((pl) => pl.id === created.playerId);
      const guestPl = guestRoundEnd?.lastRoundSummary?.placements.find((pl) => pl.id === joined.playerId);
      assert(hostPl && guestPl);
      assert.equal(
        hostRoundEnd?.selfPrivate?.settledInterestPoints,
        hostPl.pointsInterest,
        'F3: Host round_end settledInterestPoints must equal actual placement pointsInterest',
      );
      assert.equal(
        hostRoundEnd?.selfPrivate?.lockedInterestPoints,
        hostPl.pointsInterest,
        'F3: Host round_end lockedInterestPoints must equal actual placement pointsInterest',
      );
      assert.equal(
        guestRoundEnd?.selfPrivate?.settledInterestPoints,
        guestPl.pointsInterest,
        'F3: Guest round_end settledInterestPoints must equal actual placement pointsInterest',
      );

      p0Rm.detachSocket('p0_host', true);
      p0Rm.detachSocket('p0_guest', true);
    }

    console.log('All RoomManager P0, security & v2 economy regression tests passed!');
  } finally {
    clock.restore();
  }
}

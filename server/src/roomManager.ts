import {
  AI_DIFFICULTY_ORDER,
  AI_PERSONA_LIST,
  AI_PERSONAS,
  type AiDifficulty,
  type AiPersonaId,
  ALL_TACTICAL_MODULE_IDS,
  type ArenaPreview,
  type ArenaRuleId,
  ATTR_KEYS,
  type Attributes,
  type BattleHornEvent,
  type BattlePrivateState,
  type BattleSnapshot,
  BOUNTY_CONSTANTS,
  type BountyInfo,
  type BrainStrategy,
  buildArenaPreview,
  cloneCommanderOrderConfig,
  type CommanderOrderConfig,
  type CommanderOrderId,
  computeBuildPointCost,
  computeInterestPoints,
  computeRoundHpLoss,
  computeRoundScore,
  computeStreakBonus,
  countHofLines,
  DEFAULT_ATTRIBUTES,
  DEFAULT_BOARD_ID,
  DEFAULT_COMMANDER_ORDER,
  DEFAULT_POSTER_ID,
  DEFAULT_STRATEGY,
  detectRoomPreset,
  GAME_CONSTANTS,
  type GamePace,
  generate2KArchetype,
  generateModuleOffers,
  getArenaRuleConfig,
  getAttrCostDelta,
  getAttrLevelStepCost,
  getPacePreset,
  getPresetDefaultMutators,
  getUnlockedBadges,
  type HornVariant,
  IDLE_ROOM_TIMEOUT_MS,
  isUnderdogForModules,
  isValidBoardId,
  isValidCommanderOrderId,
  isValidPosterId,
  isValidRoomCode,
  isValidRoomPresetId,
  type KillCause,
  type LobbyStep,
  MAZE_BY_ID,
  MAZES,
  type MatchFunAward,
  normalizeAiDifficulty,
  normalizeRoomCode,
  type ObservedPublicClue,
  type PartyMutatorId,
  pickRandomBotPosterId,
  type PlayerPrivateState,
  type PlayerPublicState,
  type PostBattleBanner,
  type RevealedBuild,
  ROOM_CODE_CHARS,
  ROOM_CODE_LENGTH,
  ROOM_PRESET_META,
  type RoomConfig,
  type RoomPhase,
  type RoomPresetId,
  type RoomStatePayload,
  type RoundAwardInfo,
  type RoundPlacementEntry,
  type RoundPlayerBreakdown,
  type RoundSpawnAnchor,
  type RoundSummary,
  sanitizeMutators,
  type SelfRoundAttribution,
  type SeriesRecordEntry,
  type SessionSeriesState,
  type SpawnPoint,
  TANK_COLORS,
  type TacticalModuleId,
  TEAM_META,
  type TeamPublicState,
  VALID_STRATEGY_VALUES,
  WS_CLOSE_CODES,
} from '@tank-war/shared';
import {
  type CombatTuning,
  assignParticipantSpawns,
  BattleSimulation,
  type SimParticipant,
} from './engine/simulation.js';

interface InternalPlayer {
  id: string;
  reconnectToken: string;
  socketId: string | null;
  name: string;
  isBot: boolean;
  botPersona?: AiPersonaId;
  isHost: boolean;
  connected: boolean;
  leftMatchEnd: boolean;
  color: string;
  teamId: number | null;
  commanderHp: number;
  aliveInMatch: boolean;
  ready: boolean;
  rosterReady: boolean;
  posterId: string;
  boardId: string;
  profileId?: string;
  skipSummaryReady: boolean;
  rematchReady: boolean;

  attributes: Attributes;
  lockedAttributes: Attributes;
  strategy: BrainStrategy;
  buildVersion: number;
  lastAckOpId?: string;
  processedRespecOpIds: Set<string>;
  totalPointsEarned: number;
  lockedInterestPoints: number;
  winStreak: number;
  lossStreak: number;
  respecCoupons: number;
  killsTotal: number;
  assistsTotal: number;
  capturesTotal: number;
  damageTotal: number;
  roundWinsTotal: number;
  wallsBrokenTotal: number;
  multiBounceKillsTotal: number;
  tripleRicochetKillsTotal: number;
  selfSuicidesTotal: number;
  lowHpClutchTotal: number;
  decisiveClutch10PctAchieved: boolean;
  maxSingleRoundKills: number;
  maxWinStreakReached: number;
  zoneControlSecTotal: number;
  runnerUpRoundsTotal: number;
  hazardImpactTotal: number;
  eliminatedRound?: number;
  eliminatedOrder?: number;
  finalRank?: number;
  draftStrategy?: BrainStrategy;
  lastRoundAttribution?: SelfRoundAttribution;
  offeredModules?: TacticalModuleId[];
  selectedModule?: TacticalModuleId | null;
  isUnderdogOffer?: boolean;
  commanderOrder: CommanderOrderConfig;
  lastHornAtMs: number;
}

interface InternalTeam {
  teamId: number;
  name: string;
  color: string;
  commanderHp: number;
  aliveInMatch: boolean;
}

interface Room {
  code: string;
  matchId: string;
  phase: RoomPhase;
  lobbyStep: LobbyStep;
  prepFastStartLocked: boolean;
  phaseGeneration: number;
  round: number;
  phaseEndsAt: number;
  config: RoomConfig;
  players: InternalPlayer[];
  teams: InternalTeam[];
  mazeDeck: number[];
  currentMazeId?: number;
  nextArena?: ArenaPreview;
  roundSpawns: RoundSpawnAnchor[];
  lastRuleId?: ArenaRuleId;
  activeBounty?: BountyInfo;
  sim: BattleSimulation | null;
  battleLingerRemaining: number;
  postBattleBanner?: PostBattleBanner;
  lastRoundSummary?: RoundSummary;
  roundHistory: RoundSummary[];
  recentPublicClues: ObservedPublicClue[];
  champion?: RoomStatePayload['champion'];
  matchAwards?: MatchFunAward[];
  seriesMatchCount: number;
  seriesRoster?: string;
  seriesRecords: Map<string, SeriesRecordEntry>;
  nextHornEventId: number;
  eliminationCounter: number;
  pendingMatchOver: boolean;
  phaseTimer: ReturnType<typeof setTimeout> | null;
  earlyAdvanceTimer: ReturnType<typeof setTimeout> | null;
  simInterval: ReturnType<typeof setInterval> | null;
  emptyDestroyTimer: ReturnType<typeof setTimeout> | null;
  idleTimer: ReturnType<typeof setTimeout> | null;
  disconnectTimers: Map<string, ReturnType<typeof setTimeout>>;
  lastPrivateDigest: Map<string, string>;
}

export interface RoomBroadcaster {
  sendRoomState(socketId: string, payload: RoomStatePayload): void;
  sendBattleSnapshot(socketId: string, snapshot: BattleSnapshot): void;
  sendBattlePrivate?(socketId: string, state: BattlePrivateState): void;
  sendBattleHorn?(socketId: string, event: BattleHornEvent): void;
  sendRaw?(socketId: string, rawJson: string): void;
  sendError(socketId: string, message: string): void;
  closeSocket?(socketId: string, code?: number, reason?: string): void;
}

function makeCode(): string {
  let out = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    out += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
  }
  return out;
}

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function makeReconnectToken(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID().replace(/-/g, '');
  }
  return `${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export interface MatchParticipantRewardEvent {
  matchId: string;
  roomCode: string;
  profileId?: string;
  playerId: string;
  wonMatch: boolean;
  roundWins: number;
  capturesTotal: number;
  killsTotal: number;
  wallsBrokenTotal: number;
  maxSingleRoundKills: number;
  maxWinStreak: number;
  tripleRicochetKills: number;
  decisiveClutch10Pct: boolean;
  awardIds: string[];
}

/** Offline bench only. Never read from a room config or client message. */
export interface BalanceTrial extends CombatTuning {
  mvpPoints?: number;
  maxWinBonus?: number;
  uniformBrain?: boolean;
  swapSpawns?: boolean;
}

export interface RoomManagerOptions {
  trial?: BalanceTrial;
  launchAnimMs?: number;
  onMatchSettled?: (events: MatchParticipantRewardEvent[]) => void;
}

export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly socketToRoom = new Map<string, { roomCode: string; playerId: string }>();
  private readonly trial?: BalanceTrial;
  private readonly launchAnimMs: number;
  private readonly onMatchSettled?: (events: MatchParticipantRewardEvent[]) => void;

  constructor(
    private readonly broadcaster: RoomBroadcaster,
    options?: RoomManagerOptions,
  ) {
    this.trial = options?.trial;
    this.launchAnimMs = options?.launchAnimMs ?? GAME_CONSTANTS.LAUNCH_ANIM_MS;
    this.onMatchSettled = options?.onMatchSettled;
  }

  private pickColor(room: Room): string {
    const used = new Set(room.players.map((p) => p.color));
    const available = TANK_COLORS.find((c) => !used.has(c));
    return available ?? TANK_COLORS[room.players.length % TANK_COLORS.length];
  }

  private createInternalPlayer(
    room: Room,
    opts: {
      socketId: string | null;
      name: string;
      isBot: boolean;
      botPersona?: AiPersonaId;
      isHost: boolean;
      posterId?: string;
      boardId?: string;
      profileId?: string;
    },
  ): InternalPlayer {
    const pace = getPacePreset(room.config.pace);
    const teamId =
      room.config.mode === 'team' ? room.players.length % room.config.teamCount : null;
    const personaStrategy = opts.botPersona
      ? { ...AI_PERSONAS[opts.botPersona].strategy }
      : DEFAULT_STRATEGY();
    const resolvedPosterId = opts.isBot
      ? pickRandomBotPosterId(Math.floor(Math.random() * 10000) + room.players.length * 7)
      : isValidPosterId(opts.posterId)
        ? opts.posterId
        : DEFAULT_POSTER_ID;
    const resolvedBoardId =
      !opts.isBot && isValidBoardId(opts.boardId) ? opts.boardId : DEFAULT_BOARD_ID;

    return {
      id: makeId(opts.isBot ? 'bot' : 'p'),
      reconnectToken: opts.isBot ? '' : makeReconnectToken(),
      socketId: opts.socketId,
      name: opts.name.trim().slice(0, 14) || '指挥官',
      isBot: opts.isBot,
      botPersona: opts.botPersona,
      isHost: opts.isHost,
      connected: true,
      leftMatchEnd: false,
      color: this.pickColor(room),
      teamId,
      commanderHp: pace.commanderStartHp,
      aliveInMatch: true,
      ready: opts.isBot,
      rosterReady: opts.isBot,
      posterId: resolvedPosterId,
      boardId: resolvedBoardId,
      profileId: opts.profileId,
      skipSummaryReady: opts.isBot,
      rematchReady: false,
      attributes: DEFAULT_ATTRIBUTES(),
      lockedAttributes: DEFAULT_ATTRIBUTES(),
      strategy: personaStrategy,
      buildVersion: 0,
      lastAckOpId: undefined,
      processedRespecOpIds: new Set<string>(),
      totalPointsEarned: pace.openingPoints,
      lockedInterestPoints: 0,
      winStreak: 0,
      lossStreak: 0,
      respecCoupons: 0,
      killsTotal: 0,
      assistsTotal: 0,
      capturesTotal: 0,
      damageTotal: 0,
      roundWinsTotal: 0,
      wallsBrokenTotal: 0,
      multiBounceKillsTotal: 0,
      tripleRicochetKillsTotal: 0,
      selfSuicidesTotal: 0,
      lowHpClutchTotal: 0,
      decisiveClutch10PctAchieved: false,
      maxSingleRoundKills: 0,
      maxWinStreakReached: 0,
      zoneControlSecTotal: 0,
      runnerUpRoundsTotal: 0,
      hazardImpactTotal: 0,
      commanderOrder: cloneCommanderOrderConfig(DEFAULT_COMMANDER_ORDER),
      lastHornAtMs: 0,
    };
  }

  private syncTeams(room: Room, prevTeamCount?: number): void {
    const startHp = this.getMatchStartHp(room);
    const count = room.config.teamCount;
    room.teams = TEAM_META.slice(0, count).map((tm) => ({
      teamId: tm.teamId,
      name: tm.name,
      color: tm.color,
      commanderHp: startHp,
      aliveInMatch: true,
    }));

    if (room.config.mode === 'team') {
      const expandedWithEmptyNewTeams =
        typeof prevTeamCount === 'number' &&
        count > prevTeamCount &&
        room.players.length >= count &&
        !room.players.some((p) => p.teamId !== null && p.teamId >= prevTeamCount);

      room.players.forEach((p, idx) => {
        if (expandedWithEmptyNewTeams || p.teamId === null || p.teamId >= count) {
          p.teamId = idx % count;
        }
      });
    } else {
      room.players.forEach((p) => {
        p.teamId = null;
      });
    }
  }

  hasRoom(rawCode: string): boolean {
    return this.rooms.has(normalizeRoomCode(rawCode));
  }

  isSocketBound(socketId: string): boolean {
    return this.socketToRoom.has(socketId);
  }

  /**
   * Section 7.4: Prevent a second device signed into the same account from silently kicking an active seat.
   */
  isProfileInActiveSeat(profileId: string, excludeSocketId?: string): boolean {
    for (const room of this.rooms.values()) {
      if (room.phase === 'match_end') continue;
      for (const p of room.players) {
        if (
          !p.isBot &&
          p.connected &&
          p.profileId === profileId &&
          p.socketId !== excludeSocketId
        ) {
          return true;
        }
      }
    }
    return false;
  }

  generateAvailableCode(): string {
    let code = makeCode();
    let tries = 0;
    while (this.rooms.has(code) && tries < 50) {
      code = makeCode();
      tries++;
    }
    return code;
  }

  private clearIdleTimer(room: Room): void {
    if (room.idleTimer) {
      clearTimeout(room.idleTimer);
      room.idleTimer = null;
    }
  }

  private armIdleTimer(room: Room): void {
    this.clearIdleTimer(room);
    if (room.phase !== 'lobby' && room.phase !== 'match_end') return;
    room.idleTimer = setTimeout(() => {
      room.idleTimer = null;
      if (!this.rooms.has(room.code)) return;
      if (room.phase !== 'lobby' && room.phase !== 'match_end') return;
      for (const p of room.players) {
        if (!p.isBot && p.socketId) {
          this.broadcaster.sendError(p.socketId, '房间长时间未操作，已自动关闭');
          this.broadcaster.closeSocket?.(
            p.socketId,
            WS_CLOSE_CODES.IDLE_TIMEOUT,
            'Room idle timeout',
          );
        }
      }
      this.destroyRoom(room);
    }, IDLE_ROOM_TIMEOUT_MS);
  }

  createRoom(
    socketId: string,
    playerName: string,
    preferredCode?: string,
    opts?: { posterId?: string; boardId?: string; profileId?: string },
  ): { roomCode: string; playerId: string } | null {
    if (opts?.profileId && this.isProfileInActiveSeat(opts.profileId, socketId)) {
      this.broadcaster.sendError(socketId, '该账号正在对局中，暂无法在其他设备同时入座');
      return null;
    }

    this.detachSocket(socketId, true);
    let code: string;
    if (preferredCode) {
      code = normalizeRoomCode(preferredCode);
      if (!isValidRoomCode(code)) {
        this.broadcaster.sendError(socketId, '无效的房间号');
        return null;
      }
      if (this.rooms.has(code)) {
        this.broadcaster.sendError(socketId, '房间号已被占用，请重试');
        return null;
      }
    } else {
      code = this.generateAvailableCode();
    }

    const room: Room = {
      code,
      matchId: makeId('match'),
      phase: 'lobby',
      lobbyStep: 'settings',
      prepFastStartLocked: false,
      phaseGeneration: 1,
      round: 0,
      phaseEndsAt: 0,
      config: {
        mode: 'ffa',
        pace: 'classic',
        preset: 'classic',
        mutators: [],
        prepDurationSec: GAME_CONSTANTS.DEFAULT_PREP_SEC,
        respecChestForTeam: false,
        teamCount: 2,
        aiDifficulty: GAME_CONSTANTS.DEFAULT_AI_DIFFICULTY,
        allowManualCommanderOrder: true,
      },
      players: [],
      teams: [],
      mazeDeck: [],
      roundSpawns: [],
      sim: null,
      battleLingerRemaining: 0,
      roundHistory: [],
      recentPublicClues: [],
      matchAwards: undefined,
      seriesMatchCount: 0,
      seriesRecords: new Map(),
      nextHornEventId: 1,
      eliminationCounter: 0,
      pendingMatchOver: false,
      phaseTimer: null,
      earlyAdvanceTimer: null,
      simInterval: null,
      emptyDestroyTimer: null,
      idleTimer: null,
      disconnectTimers: new Map(),
      lastPrivateDigest: new Map(),
    };
    this.syncTeams(room);

    const host = this.createInternalPlayer(room, {
      socketId,
      name: playerName,
      isBot: false,
      isHost: true,
      posterId: opts?.posterId,
      boardId: opts?.boardId,
      profileId: opts?.profileId,
    });
    room.players.push(host);
    this.rooms.set(code, room);
    this.socketToRoom.set(socketId, { roomCode: code, playerId: host.id });

    this.armIdleTimer(room);
    this.broadcastRoomState(room);
    return { roomCode: code, playerId: host.id };
  }

  createQuickSoloRoom(
    socketId: string,
    playerName: string,
    botCount = 3,
    mode: 'ffa' | 'team' = 'ffa',
    preferredCode?: string,
    pace: GamePace = 'classic',
    preset?: RoomPresetId,
    mutators?: PartyMutatorId[],
    opts?: { posterId?: string; boardId?: string; profileId?: string; autoStart?: boolean },
  ): { roomCode: string; playerId: string } | null {
    const created = this.createRoom(socketId, playerName, preferredCode, opts);
    if (!created) return null;
    const { roomCode, playerId } = created;
    const room = this.rooms.get(roomCode)!;
    room.lobbyStep = 'roster';
    if (mode === 'team') {
      room.config.mode = 'team';
      room.config.teamCount = 2;
    }
    const resolvedPreset: RoomPresetId = isValidRoomPresetId(preset)
      ? preset
      : pace === 'turbo'
        ? 'turbo'
        : 'classic';
    const resolvedPace: GamePace =
      resolvedPreset === 'party' ? 'turbo' : resolvedPreset === 'turbo' ? 'turbo' : pace;
    const resolvedMutators =
      Array.isArray(mutators) && mutators.length > 0
        ? sanitizeMutators(mutators, room.config.mode)
        : getPresetDefaultMutators(resolvedPreset, room.config.mode);

    room.config.pace = resolvedPace;
    room.config.mutators = resolvedMutators;
    room.config.preset = detectRoomPreset(resolvedPace, resolvedMutators);
    room.config.prepDurationSec = getPacePreset(resolvedPace).defaultPrepSec;
    const startHp = this.getMatchStartHp(room);
    const openingPts = this.getMatchOpeningPoints(room);
    for (const p of room.players) {
      p.commanderHp = startHp;
      p.totalPointsEarned = openingPts;
    }
    this.syncTeams(room);
    const safeBotCount =
      typeof botCount === 'number' && Number.isInteger(botCount) ? botCount : 3;
    const clampedBots = Math.max(1, Math.min(GAME_CONSTANTS.MAX_PLAYERS - 1, safeBotCount));
    const personas = shuffle(AI_PERSONA_LIST);
    for (let i = 0; i < clampedBots; i++) {
      this.addBotInternal(room, personas[i % personas.length].id);
    }
    this.armIdleTimer(room);
    if (opts?.autoStart) {
      this.startMatch(socketId);
    } else {
      this.broadcastRoomState(room);
    }
    return { roomCode, playerId };
  }

  private hasMutator(room: Room, id: PartyMutatorId): boolean {
    return Boolean(room.config.mutators?.includes(id));
  }

  private getMatchStartHp(room: Room): number {
    if (this.hasMutator(room, 'one_life')) return 1;
    return getPacePreset(room.config.pace).commanderStartHp;
  }

  private getMatchOpeningPoints(room: Room): number {
    if (this.hasMutator(room, 'one_life')) return 24;
    return getPacePreset(room.config.pace).openingPoints;
  }

  private generateMirrorOpeningAttrs(): Attributes {
    const templates: Array<Partial<Attributes>> = [
      { armor: 6, firepower: 3 },
      { firepower: 6, mobility: 3 },
      { armor: 3, mobility: 3, firepower: 3, engineering: 3 },
      { precision: 6, armor: 3 },
      { ballistics: 6, armor: 3 },
    ];
    const pick = templates[Math.floor(Math.random() * templates.length)];
    return { ...DEFAULT_ATTRIBUTES(), ...pick };
  }

  private evaluateLeaderBounty(room: Room): BountyInfo | undefined {
    if (!this.hasMutator(room, 'bounty_hunt') || room.config.mode !== 'ffa') return undefined;
    if (room.round < BOUNTY_CONSTANTS.MIN_ROUND) return undefined;
    const alive = room.players.filter((p) => p.aliveInMatch);
    if (alive.length < BOUNTY_CONSTANTS.MIN_ALIVE_PLAYERS) return undefined;

    const maxStartHp = Math.max(1, this.getMatchStartHp(room));
    const maxPts = Math.max(1, ...alive.map((p) => p.totalPointsEarned));
    const scored = alive
      .map((p) => ({
        p,
        score:
          (p.commanderHp / maxStartHp) * 0.45 +
          (p.totalPointsEarned / maxPts) * 0.4 +
          Math.min(p.winStreak, 4) * 0.04,
      }))
      .sort((a, b) => b.score - a.score || b.p.commanderHp - a.p.commanderHp);

    if (scored.length < 2) return undefined;
    const lead = scored[0];
    const second = scored[1];
    if (lead.score - second.score < BOUNTY_CONSTANTS.MIN_LEAD_GAP) return undefined;

    return {
      targetId: lead.p.id,
      targetName: lead.p.name,
      targetColor: lead.p.color,
      reason: `血量 ${lead.p.commanderHp} HP · 累计 ${lead.p.totalPointsEarned} 点${lead.p.winStreak >= 2 ? ` · ${lead.p.winStreak}连胜` : ''}`,
    };
  }

  private clearEarlyAdvanceTimer(room: Room): void {
    if (room.earlyAdvanceTimer) {
      clearTimeout(room.earlyAdvanceTimer);
      room.earlyAdvanceTimer = null;
    }
  }

  private clearPlayerDisconnectTimer(room: Room, playerId: string): void {
    const timer = room.disconnectTimers.get(playerId);
    if (timer) {
      clearTimeout(timer);
      room.disconnectTimers.delete(playerId);
    }
  }

  private clearAllDisconnectTimers(room: Room): void {
    for (const timer of room.disconnectTimers.values()) {
      clearTimeout(timer);
    }
    room.disconnectTimers.clear();
  }

  private transferHostToOnlineHuman(room: Room, excludePlayerId?: string): boolean {
    const nextHost = room.players.find(
      (p) => !p.isBot && p.connected && p.id !== excludePlayerId,
    );
    if (!nextHost) return false;
    for (const p of room.players) {
      p.isHost = p.id === nextHost.id;
    }
    return true;
  }

  joinRoom(
    rawCode: string,
    socketId: string,
    playerName: string,
    reconnectPlayerId?: string,
    reconnectToken?: string,
    opts?: { posterId?: string; boardId?: string; profileId?: string },
  ): { roomCode: string; playerId: string } | null {
    const code = rawCode.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      this.broadcaster.sendError(socketId, `房间 ${code} 不存在或已解散`);
      return null;
    }

    // Attempt authenticated seat reconnect
    if (reconnectPlayerId) {
      const existing = room.players.find((p) => p.id === reconnectPlayerId && !p.isBot);
      if (
        !existing ||
        !reconnectToken ||
        existing.reconnectToken !== reconnectToken
      ) {
        this.broadcaster.sendError(socketId, '会话已失效或身份校验失败，请重新加入房间');
        return null;
      }

      const currentMapping = this.socketToRoom.get(socketId);
      if (
        currentMapping &&
        (currentMapping.roomCode !== code || currentMapping.playerId !== existing.id)
      ) {
        if (opts?.profileId && this.isProfileInActiveSeat(opts.profileId, socketId)) {
      this.broadcaster.sendError(socketId, '该账号正在对局中，暂无法在其他设备同时入座');
      return null;
    }

    this.detachSocket(socketId, true);
      }

      if (room.emptyDestroyTimer) {
        clearTimeout(room.emptyDestroyTimer);
        room.emptyDestroyTimer = null;
      }
      this.clearPlayerDisconnectTimer(room, existing.id);

      const prevSocketId = existing.socketId;
      if (prevSocketId && prevSocketId !== socketId) {
        // Atomically invalidate previous socket mapping BEFORE notifying old socket
        this.socketToRoom.delete(prevSocketId);
      }

      existing.socketId = socketId;
      existing.connected = true;
      existing.leftMatchEnd = false;
      this.socketToRoom.set(socketId, { roomCode: code, playerId: existing.id });

      // Ensure room has an online host if all previous hosts were offline
      const hasOnlineHost = room.players.some((p) => !p.isBot && p.isHost && p.connected);
      if (!hasOnlineHost) {
        for (const p of room.players) p.isHost = p.id === existing.id;
      }

      if (prevSocketId && prevSocketId !== socketId) {
        this.broadcaster.closeSocket?.(
          prevSocketId,
          WS_CLOSE_CODES.SESSION_REPLACED,
          'Session replaced by newer connection',
        );
      }

      if (room.phase === 'prep') {
        this.syncPrepReadyTimer(room);
      }

      this.armIdleTimer(room);
      this.broadcastRoomState(room);
      if (room.phase === 'battle' && room.sim) {
        const baseSnap = room.sim.buildSnapshot();
        const withBanner = room.postBattleBanner
          ? { ...baseSnap, postBattleBanner: room.postBattleBanner }
          : baseSnap;
        this.broadcaster.sendBattleSnapshot(socketId, withBanner);
        this.pushBattlePrivateForPlayer(room, existing, true);
      }
      return { roomCode: code, playerId: existing.id };
    }

    if (room.phase !== 'lobby') {
      this.broadcaster.sendError(socketId, '对局已开始，暂无法加入新玩家');
      return null;
    }
    if (room.players.length >= GAME_CONSTANTS.MAX_PLAYERS) {
      this.broadcaster.sendError(socketId, '房间人数已满（最多 8 人）');
      return null;
    }
    if (opts?.profileId && this.isProfileInActiveSeat(opts.profileId, socketId)) {
      this.broadcaster.sendError(socketId, '该账号正在对局中，暂无法在其他设备同时入座');
      return null;
    }

    this.detachSocket(socketId, true);
    if (room.emptyDestroyTimer) {
      clearTimeout(room.emptyDestroyTimer);
      room.emptyDestroyTimer = null;
    }
    const hasOnlineHost = room.players.some((p) => !p.isBot && p.isHost && p.connected);
    const player = this.createInternalPlayer(room, {
      socketId,
      name: playerName,
      isBot: false,
      isHost: !hasOnlineHost,
      posterId: opts?.posterId,
      boardId: opts?.boardId,
      profileId: opts?.profileId,
    });
    if (!hasOnlineHost) {
      for (const p of room.players) p.isHost = false;
    }
    room.players.push(player);
    this.resetHumanRosterReady(room);
    this.socketToRoom.set(socketId, { roomCode: code, playerId: player.id });
    this.armIdleTimer(room);
    this.broadcastRoomState(room);
    return { roomCode: code, playerId: player.id };
  }

  detachSocket(socketId: string, isExplicitLeave = false): void {
    const mapping = this.socketToRoom.get(socketId);
    if (!mapping) return;
    this.socketToRoom.delete(socketId);

    const room = this.rooms.get(mapping.roomCode);
    if (!room) return;
    const player = room.players.find((p) => p.id === mapping.playerId);
    if (!player) return;

    // Guard against stale socket close arriving after a newer socket has taken over this seat
    if (player.socketId !== socketId) return;

    if (room.phase === 'lobby') {
      this.clearPlayerDisconnectTimer(room, player.id);
      if (isExplicitLeave) {
        room.players = room.players.filter((p) => p.id !== player.id);
        if (player.isHost) {
          this.transferHostToOnlineHuman(room);
        }
      } else {
        player.connected = false;
        player.socketId = null;
        const graceTimer = setTimeout(() => {
          room.disconnectTimers.delete(player.id);
          if (this.rooms.get(room.code) !== room) return;
          if (room.phase !== 'lobby' || player.connected) return;
          room.players = room.players.filter((p) => p.id !== player.id);
          if (player.isHost) {
            this.transferHostToOnlineHuman(room);
          }
          const anyOnline = room.players.some((p) => !p.isBot && p.connected);
          if (!anyOnline) {
            this.destroyRoom(room);
          } else {
            this.broadcastRoomState(room);
          }
        }, GAME_CONSTANTS.EMPTY_ROOM_GRACE_MS);
        room.disconnectTimers.set(player.id, graceTimer);
      }
    } else if (room.phase === 'match_end') {
      this.clearPlayerDisconnectTimer(room, player.id);
      player.connected = false;
      player.socketId = null;
      player.rematchReady = false;
      if (isExplicitLeave) {
        player.leftMatchEnd = true;
        if (player.isHost) {
          this.transferHostToOnlineHuman(room, player.id);
        }
      } else if (player.isHost) {
        const graceTimer = setTimeout(() => {
          room.disconnectTimers.delete(player.id);
          if (this.rooms.get(room.code) !== room) return;
          if (room.phase !== 'match_end' || player.connected || !player.isHost) return;
          if (this.transferHostToOnlineHuman(room, player.id)) {
            this.broadcastRoomState(room);
          }
        }, GAME_CONSTANTS.EMPTY_ROOM_GRACE_MS);
        room.disconnectTimers.set(player.id, graceTimer);
      }
    } else {
      player.connected = false;
      player.socketId = null;
      if (isExplicitLeave && player.isHost) {
        this.transferHostToOnlineHuman(room, player.id);
      }
      if (room.phase === 'prep') {
        this.syncPrepReadyTimer(room);
      } else if (room.phase === 'round_end') {
        this.checkAllHumansSkipSummary(room);
      }
    }

    const anyHumanConnected = room.players.some((p) => !p.isBot && p.connected);
    if (!anyHumanConnected) {
      if (isExplicitLeave) {
        this.destroyRoom(room);
      } else if (!room.emptyDestroyTimer) {
        // Grace period so solo players or refreshing clients can reconnect seamlessly
        room.emptyDestroyTimer = setTimeout(() => {
          room.emptyDestroyTimer = null;
          const stillEmpty = !room.players.some((p) => !p.isBot && p.connected);
          if (stillEmpty && this.rooms.get(room.code) === room) {
            this.destroyRoom(room);
          }
        }, GAME_CONSTANTS.EMPTY_ROOM_GRACE_MS);
      }
    } else {
      this.broadcastRoomState(room);
    }
  }

  private destroyRoom(room: Room): void {
    room.phaseGeneration++;
    if (room.phaseTimer) clearTimeout(room.phaseTimer);
    this.clearEarlyAdvanceTimer(room);
    if (room.simInterval) clearInterval(room.simInterval);
    if (room.emptyDestroyTimer) clearTimeout(room.emptyDestroyTimer);
    if (room.idleTimer) clearTimeout(room.idleTimer);
    this.clearAllDisconnectTimers(room);
    room.phaseTimer = null;
    room.simInterval = null;
    room.emptyDestroyTimer = null;
    room.idleTimer = null;
    room.sim = null;
    for (const [sid, mapping] of this.socketToRoom.entries()) {
      if (mapping.roomCode === room.code) {
        this.socketToRoom.delete(sid);
      }
    }
    this.rooms.delete(room.code);
  }

  private getContext(socketId: string): { room: Room; player: InternalPlayer } | null {
    const mapping = this.socketToRoom.get(socketId);
    if (!mapping) return null;
    const room = this.rooms.get(mapping.roomCode);
    if (!room) return null;
    const player = room.players.find((p) => p.id === mapping.playerId);
    if (!player || player.socketId !== socketId) return null;
    return { room, player };
  }

  updateConfig(socketId: string, partial: Partial<RoomConfig>): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (!player.isHost || room.phase !== 'lobby') return;

    if (partial.seriesLength === 0 || partial.seriesLength === 3 || partial.seriesLength === 5) {
      if ((room.config.seriesLength ?? 0) !== partial.seriesLength) {
        this.clearSeries(room);
        room.config.seriesLength = partial.seriesLength;
      }
    }
    const prevTeamCount = room.config.teamCount;
    if (partial.mode === 'ffa' || partial.mode === 'team') {
      room.config.mode = partial.mode;
      // Re-sanitize mutators when switching mode (e.g. FFA-only bounty_hunt in team mode)
      if (room.config.mutators && room.config.mutators.length > 0) {
        room.config.mutators =
          room.config.preset === 'party' && partial.mutators === undefined
            ? getPresetDefaultMutators('party', room.config.mode)
            : sanitizeMutators(room.config.mutators, room.config.mode);
      }
    }
    if (isValidRoomPresetId(partial.preset)) {
      const presetMeta = ROOM_PRESET_META[partial.preset];
      room.config.preset = partial.preset;
      room.config.pace = presetMeta.pace;
      room.config.mutators = getPresetDefaultMutators(partial.preset, room.config.mode);
      if (partial.prepDurationSec === undefined) {
        room.config.prepDurationSec = getPacePreset(presetMeta.pace).defaultPrepSec;
      }
    }
    if (partial.pace === 'classic' || partial.pace === 'turbo') {
      if (room.config.pace !== partial.pace) {
        room.config.pace = partial.pace;
        const nextPreset = getPacePreset(partial.pace);
        if (partial.prepDurationSec === undefined) {
          room.config.prepDurationSec = nextPreset.defaultPrepSec;
        }
      }
    }
    if (Array.isArray(partial.mutators)) {
      room.config.mutators = sanitizeMutators(partial.mutators, room.config.mode);
    }
    room.config.preset = detectRoomPreset(room.config.pace, room.config.mutators ?? []);
    const startHpNow = this.getMatchStartHp(room);
    const openingPtsNow = this.getMatchOpeningPoints(room);
    for (const p of room.players) {
      p.commanderHp = startHpNow;
      p.totalPointsEarned = openingPtsNow;
    }
    if (
      typeof partial.teamCount === 'number' &&
      (partial.teamCount === 2 || partial.teamCount === 3 || partial.teamCount === 4)
    ) {
      room.config.teamCount = partial.teamCount;
    }
    if (
      typeof partial.prepDurationSec === 'number' &&
      Number.isInteger(partial.prepDurationSec)
    ) {
      room.config.prepDurationSec = Math.max(12, Math.min(45, partial.prepDurationSec));
    }
    if (typeof partial.respecChestForTeam === 'boolean') {
      room.config.respecChestForTeam = partial.respecChestForTeam;
    }
    if (typeof partial.aiDifficulty === 'string') {
      const rawDiff = partial.aiDifficulty as string;
      const normalized = normalizeAiDifficulty(rawDiff);
      if (
        AI_DIFFICULTY_ORDER.includes(rawDiff as AiDifficulty) ||
        rawDiff === 'rookie' ||
        rawDiff === 'pro' ||
        rawDiff === 'all_star' ||
        rawDiff === 'hof'
      ) {
        room.config.aiDifficulty = normalized;
      }
    }
    if (typeof partial.allowManualCommanderOrder === 'boolean') {
      room.config.allowManualCommanderOrder = partial.allowManualCommanderOrder;
    }

    this.syncTeams(room, prevTeamCount);
    this.resetHumanRosterReady(room);
    this.armIdleTimer(room);
    this.broadcastRoomState(room);
  }

  private resetHumanRosterReady(room: Room, teamIds?: ReadonlySet<number>): void {
    for (const p of room.players) {
      if (p.isBot) continue;
      if (!teamIds || (p.teamId !== null && teamIds.has(p.teamId))) {
        p.rosterReady = false;
      }
    }
  }

  setLobbyStep(socketId: string, step: LobbyStep): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (!player.isHost || room.phase !== 'lobby') return;
    if (room.lobbyStep === step) return;
    room.lobbyStep = step;
    this.armIdleTimer(room);
    this.broadcastRoomState(room);
  }

  setRosterReady(socketId: string, ready: boolean): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'lobby' || player.isBot || !player.connected) return;
    player.rosterReady = Boolean(ready);
    this.armIdleTimer(room);
    this.broadcastRoomState(room);
  }

  setPlayerCosmetics(socketId: string, posterId?: string, boardId?: string): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (player.isBot || !player.connected) return;
    if (room.phase !== 'lobby' && room.phase !== 'match_end') return;
    let changed = false;
    if (posterId !== undefined && isValidPosterId(posterId) && player.posterId !== posterId) {
      player.posterId = posterId;
      changed = true;
    }
    if (boardId !== undefined && isValidBoardId(boardId) && player.boardId !== boardId) {
      player.boardId = boardId;
      changed = true;
    }
    if (changed) {
      this.armIdleTimer(room);
      this.broadcastRoomState(room);
    }
  }

  balanceTeams(socketId: string): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (!player.isHost || room.phase !== 'lobby' || room.config.mode !== 'team') return;
    const activeRoster = room.players.filter((p) => p.isBot || p.connected);
    const count = room.config.teamCount;
    const affected = new Set<number>();
    activeRoster.forEach((p, idx) => {
      const targetTeam = idx % count;
      if (p.teamId !== targetTeam) {
        if (p.teamId !== null) affected.add(p.teamId);
        affected.add(targetTeam);
        p.teamId = targetTeam;
      }
    });
    if (affected.size > 0) {
      this.resetHumanRosterReady(room, affected);
    }
    this.armIdleTimer(room);
    this.broadcastRoomState(room);
  }

  private nextBotName(room: Room): string {
    const usedNames = new Set(room.players.map((p) => p.name));
    for (let i = 1; i <= 999; i++) {
      const candidate = String(i).padStart(3, '0');
      if (!usedNames.has(candidate)) return candidate;
    }
    return String(room.players.length + 1).padStart(3, '0');
  }

  private pickBotPersona(room: Room, personaId?: AiPersonaId): AiPersonaId {
    if (personaId && AI_PERSONAS[personaId]) return personaId;
    const usedPersonas = new Set(room.players.filter((p) => p.isBot && p.botPersona).map((p) => p.botPersona!));
    const unused = AI_PERSONA_LIST.filter((per) => !usedPersonas.has(per.id));
    const pool = unused.length > 0 ? unused : AI_PERSONA_LIST;
    return pool[Math.floor(Math.random() * pool.length)].id;
  }

  private addBotInternal(room: Room, personaId?: AiPersonaId): void {
    if (room.players.length >= GAME_CONSTANTS.MAX_PLAYERS) return;
    const chosenPersonaId = this.pickBotPersona(room, personaId);
    const bot = this.createInternalPlayer(room, {
      socketId: null,
      name: this.nextBotName(room),
      isBot: true,
      botPersona: chosenPersonaId,
      isHost: false,
    });
    room.players.push(bot);
  }

  addBot(socketId: string, personaId?: AiPersonaId): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (!player.isHost || room.phase !== 'lobby') return;
    if (room.players.length >= GAME_CONSTANTS.MAX_PLAYERS) {
      this.broadcaster.sendError(socketId, '已达最大人数上限 (8)');
      return;
    }
    this.addBotInternal(room, personaId);
    this.resetHumanRosterReady(room);
    this.armIdleTimer(room);
    this.broadcastRoomState(room);
  }

  removeBot(socketId: string, targetId: string): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (!player.isHost || room.phase !== 'lobby') return;
    const before = room.players.length;
    room.players = room.players.filter((p) => !(p.id === targetId && p.isBot));
    if (room.players.length !== before) {
      this.resetHumanRosterReady(room);
    }
    this.armIdleTimer(room);
    this.broadcastRoomState(room);
  }

  setPlayerTeam(socketId: string, targetId: string, teamId: number): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'lobby' || room.config.mode !== 'team') return;
    if (!player.isHost && player.id !== targetId) return;
    if (!Number.isInteger(teamId) || teamId < 0 || teamId >= room.config.teamCount) {
      this.broadcaster.sendError(socketId, '队伍编号无效');
      return;
    }

    const target = room.players.find((p) => p.id === targetId);
    if (!target) return;
    const prevTeam = target.teamId;
    if (prevTeam !== teamId) {
      const affected = new Set<number>([teamId]);
      if (prevTeam !== null) affected.add(prevTeam);
      target.teamId = teamId;
      this.resetHumanRosterReady(room, affected);
    }
    this.armIdleTimer(room);
    this.broadcastRoomState(room);
  }

  startMatch(socketId: string): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (!player.isHost || !player.connected || room.phase !== 'lobby') return;

    // Prune disconnected human seats before validating roster so offline seats never enter battle
    const beforeCount = room.players.length;
    const disconnectedHumans = room.players.filter((p) => !p.isBot && !p.connected);
    if (disconnectedHumans.length > 0) {
      for (const dp of disconnectedHumans) {
        this.clearPlayerDisconnectTimer(room, dp.id);
      }
      room.players = room.players.filter((p) => p.isBot || p.connected);
    }

    if (room.players.length < GAME_CONSTANTS.MIN_PLAYERS) {
      if (room.players.length !== beforeCount) this.broadcastRoomState(room);
      this.broadcaster.sendError(socketId, '至少需要 2 台在线坦克（可添加电脑 AI 凑桌）');
      return;
    }

    if (room.config.mode === 'team') {
      const populatedTeams = new Set(room.players.map((p) => p.teamId).filter((t) => t !== null));
      if (populatedTeams.size < 2) {
        if (room.players.length !== beforeCount) this.broadcastRoomState(room);
        this.broadcaster.sendError(socketId, '组队模式至少需要 2 支有成员的队伍');
        return;
      }
    }

    if (room.config.seriesLength && new Set(room.players.map(p =>
      room.config.mode === 'team' ? p.teamId : p.id)).size !== 2) {
      this.broadcaster.sendError(socketId, '固定赛制仅限两人混战或两支队伍');
      this.broadcastRoomState(room);
      return;
    }

    // F1: Enforce roster confirmation uniformly for all multiplayer rooms (regardless of lobbyStep)
    const otherOnlineHumans = room.players.filter(
      (p) => !p.isBot && p.connected && p.id !== player.id,
    );
    if (otherOnlineHumans.length > 0) {
      const unreadyOthers = otherOnlineHumans.filter((p) => !p.rosterReady);
      if (unreadyOthers.length > 0) {
        if (room.lobbyStep !== 'roster') {
          room.lobbyStep = 'roster';
          this.broadcastRoomState(room);
        }
        this.broadcaster.sendError(
          socketId,
          `等待 ${unreadyOthers.map((p) => p.name).join('、')} 确认出战`,
        );
        return;
      }
      player.rosterReady = true;
    } else if (room.lobbyStep === 'roster') {
      player.rosterReady = true;
    }

    this.prepareSeries(room);
    // Initialize match state
    this.clearAllDisconnectTimers(room);
    room.matchId = makeId('match');
    room.round = 0;
    room.lastRoundSummary = undefined;
    room.roundHistory = [];
    room.roundSpawns = [];
    room.prepFastStartLocked = false;
    room.recentPublicClues = [];
    room.champion = undefined;
    room.matchAwards = undefined;
    room.eliminationCounter = 0;
    room.mazeDeck = shuffle(MAZES.map((m) => m.id));
    room.nextArena = undefined;
    room.lastRuleId = undefined;
    room.activeBounty = undefined;
    this.syncTeams(room);

    const startHp = this.getMatchStartHp(room);
    const openingPts = this.getMatchOpeningPoints(room);
    // Mark teams with 0 players as not alive
    if (room.config.mode === 'team') {
      for (const team of room.teams) {
        const hasMember = room.players.some((p) => p.teamId === team.teamId);
        team.aliveInMatch = hasMember;
        team.commanderHp = hasMember ? startHp : 0;
      }
    }

    for (const p of room.players) {
      p.commanderHp = startHp;
      p.aliveInMatch = true;
      p.leftMatchEnd = false;
      p.ready = p.isBot;
      p.skipSummaryReady = p.isBot;
      p.rematchReady = false;
      p.attributes = DEFAULT_ATTRIBUTES();
      p.lockedAttributes = DEFAULT_ATTRIBUTES();
      p.strategy = p.botPersona
        ? { ...AI_PERSONAS[p.botPersona].strategy }
        : DEFAULT_STRATEGY();
      p.buildVersion = 0;
      p.lastAckOpId = undefined;
      p.processedRespecOpIds.clear();
      p.totalPointsEarned = openingPts;
      p.lockedInterestPoints = 0;
      p.winStreak = 0;
      p.lossStreak = 0;
      p.respecCoupons = 0;
      p.killsTotal = 0;
      p.assistsTotal = 0;
      p.capturesTotal = 0;
      p.damageTotal = 0;
      p.roundWinsTotal = 0;
      p.wallsBrokenTotal = 0;
      p.multiBounceKillsTotal = 0;
      p.tripleRicochetKillsTotal = 0;
      p.selfSuicidesTotal = 0;
      p.lowHpClutchTotal = 0;
      p.decisiveClutch10PctAchieved = false;
      p.maxSingleRoundKills = 0;
      p.maxWinStreakReached = 0;
      p.zoneControlSecTotal = 0;
      p.runnerUpRoundsTotal = 0;
      p.hazardImpactTotal = 0;
      p.eliminatedRound = undefined;
      p.eliminatedOrder = undefined;
      p.finalRank = undefined;
      p.draftStrategy = undefined;
      p.lastRoundAttribution = undefined;
      p.offeredModules = undefined;
      p.selectedModule = null;
      p.isUnderdogOffer = false;
      p.commanderOrder = cloneCommanderOrderConfig(p.commanderOrder);
    }
    room.matchAwards = undefined;

    this.enterLaunchPhase(room);
  }

  private enterLaunchPhase(room: Room): void {
    if (this.launchAnimMs <= 0) {
      this.enterPrepPhase(room);
      return;
    }
    room.phaseGeneration++;
    const gen = room.phaseGeneration;
    if (room.phaseTimer) clearTimeout(room.phaseTimer);
    this.clearEarlyAdvanceTimer(room);
    this.clearIdleTimer(room);
    room.phase = 'launching';
    room.phaseEndsAt = Date.now() + this.launchAnimMs;
    this.broadcastRoomState(room);

    room.phaseTimer = setTimeout(() => {
      if (
        this.rooms.get(room.code) !== room ||
        room.phase !== 'launching' ||
        room.phaseGeneration !== gen
      ) {
        return;
      }
      this.enterPrepPhase(room);
    }, this.launchAnimMs);
  }

  returnToLobby(socketId: string): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (!player.isHost || !player.connected || room.phase !== 'match_end') return;

    room.phaseGeneration++;
    if (room.phaseTimer) clearTimeout(room.phaseTimer);
    this.clearEarlyAdvanceTimer(room);
    if (room.simInterval) clearInterval(room.simInterval);
    this.clearAllDisconnectTimers(room);
    room.phaseTimer = null;
    room.simInterval = null;
    room.sim = null;
    room.battleLingerRemaining = 0;
    room.postBattleBanner = undefined;
    room.phase = 'lobby';
    room.lobbyStep = 'roster';
    room.prepFastStartLocked = false;
    room.round = 0;
    room.phaseEndsAt = 0;
    room.nextArena = undefined;
    room.roundSpawns = [];
    room.lastRuleId = undefined;
    room.activeBounty = undefined;
    room.lastRoundSummary = undefined;
    room.roundHistory = [];
    room.champion = undefined;
    room.matchAwards = undefined;

    // Remove players who left during match_end or are disconnected when returning to lobby
    room.players = room.players.filter((p) => p.isBot || (p.connected && !p.leftMatchEnd));
    if (!room.players.some((p) => !p.isBot && p.isHost && p.connected)) {
      this.transferHostToOnlineHuman(room);
    }

    const lobbyStartHp = this.getMatchStartHp(room);
    const lobbyOpenPts = this.getMatchOpeningPoints(room);
    for (const p of room.players) {
      p.commanderHp = lobbyStartHp;
      p.totalPointsEarned = lobbyOpenPts;
      p.aliveInMatch = true;
      p.leftMatchEnd = false;
      p.ready = p.isBot;
      p.rosterReady = p.isBot;
      p.rematchReady = false;
    }
    this.syncTeams(room);
    this.armIdleTimer(room);
    this.broadcastRoomState(room);
  }

  voteRematch(socketId: string, ready: boolean): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'match_end' || player.isBot || !player.connected || player.leftMatchEnd) {
      return;
    }

    player.rematchReady = Boolean(ready);

    const eligibleHumans = room.players.filter(
      (p) => !p.isBot && p.connected && !p.leftMatchEnd,
    );
    if (eligibleHumans.length > 0 && eligibleHumans.every((p) => p.rematchReady)) {
      const survivingParticipants = room.players.filter(
        (p) => p.isBot || (p.connected && !p.leftMatchEnd),
      );
      if (survivingParticipants.length < GAME_CONSTANTS.MIN_PLAYERS) {
        this.broadcaster.sendError(socketId, '在线人数不足 2 人，请返回大厅添加 AI 后开局');
        this.broadcastRoomState(room);
        return;
      }
      if (room.config.mode === 'team') {
        const populatedTeams = new Set(
          survivingParticipants.map((p) => p.teamId).filter((t) => t !== null),
        );
        if (populatedTeams.size < 2) {
          this.broadcaster.sendError(socketId, '剩余队伍不足 2 支，请返回大厅重新分队');
          this.broadcastRoomState(room);
          return;
        }
      }
      this.executeRematch(room);
      return;
    }

    this.broadcastRoomState(room);
  }

  private executeRematch(room: Room): void {
    room.phaseGeneration++;
    if (room.phaseTimer) clearTimeout(room.phaseTimer);
    this.clearEarlyAdvanceTimer(room);
    if (room.simInterval) clearInterval(room.simInterval);
    this.clearAllDisconnectTimers(room);
    room.phaseTimer = null;
    room.simInterval = null;
    room.sim = null;
    room.battleLingerRemaining = 0;
    room.postBattleBanner = undefined;
    room.matchId = makeId('match');
    room.round = 0;
    room.lastRoundSummary = undefined;
    room.roundHistory = [];
    room.roundSpawns = [];
    room.prepFastStartLocked = false;
    room.recentPublicClues = [];
    room.champion = undefined;
    room.matchAwards = undefined;
    room.eliminationCounter = 0;
    room.pendingMatchOver = false;
    room.mazeDeck = shuffle(MAZES.map((m) => m.id));
    room.nextArena = undefined;
    room.lastRuleId = undefined;
    room.activeBounty = undefined;

    // Remove departed/disconnected humans while keeping online players, bots, teams, colors & config
    room.players = room.players.filter((p) => p.isBot || (p.connected && !p.leftMatchEnd));
    this.prepareSeries(room);
    if (!room.players.some((p) => !p.isBot && p.isHost && p.connected)) {
      this.transferHostToOnlineHuman(room);
    }
    this.syncTeams(room);

    const rematchStartHp = this.getMatchStartHp(room);
    const rematchOpenPts = this.getMatchOpeningPoints(room);
    if (room.config.mode === 'team') {
      for (const team of room.teams) {
        const hasMember = room.players.some((p) => p.teamId === team.teamId);
        team.aliveInMatch = hasMember;
        team.commanderHp = hasMember ? rematchStartHp : 0;
      }
    }

    for (const p of room.players) {
      p.commanderHp = rematchStartHp;
      p.aliveInMatch = true;
      p.leftMatchEnd = false;
      p.ready = p.isBot;
      p.skipSummaryReady = p.isBot;
      p.rematchReady = false;
      p.attributes = DEFAULT_ATTRIBUTES();
      p.lockedAttributes = DEFAULT_ATTRIBUTES();
      // Preserve human players' preferred BrainStrategy from the previous match; reset bots to persona base
      if (p.isBot && p.botPersona) {
        p.strategy = { ...AI_PERSONAS[p.botPersona].strategy };
      } else {
        p.strategy = { ...p.strategy };
      }
      p.buildVersion = 0;
      p.lastAckOpId = undefined;
      p.processedRespecOpIds.clear();
      p.totalPointsEarned = rematchOpenPts;
      p.lockedInterestPoints = 0;
      p.winStreak = 0;
      p.lossStreak = 0;
      p.respecCoupons = 0;
      p.killsTotal = 0;
      p.assistsTotal = 0;
      p.capturesTotal = 0;
      p.damageTotal = 0;
      p.roundWinsTotal = 0;
      p.wallsBrokenTotal = 0;
      p.multiBounceKillsTotal = 0;
      p.tripleRicochetKillsTotal = 0;
      p.selfSuicidesTotal = 0;
      p.lowHpClutchTotal = 0;
      p.decisiveClutch10PctAchieved = false;
      p.maxSingleRoundKills = 0;
      p.maxWinStreakReached = 0;
      p.zoneControlSecTotal = 0;
      p.runnerUpRoundsTotal = 0;
      p.hazardImpactTotal = 0;
      p.eliminatedRound = undefined;
      p.eliminatedOrder = undefined;
      p.finalRank = undefined;
      p.draftStrategy = undefined;
      p.lastRoundAttribution = undefined;
      p.offeredModules = undefined;
      p.selectedModule = null;
      p.isUnderdogOffer = false;
      p.commanderOrder = cloneCommanderOrderConfig(p.commanderOrder);
    }

    this.enterPrepPhase(room);
  }

  resetSeries(socketId: string): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (!player.isHost || (room.phase !== 'lobby' && room.phase !== 'match_end')) return;
    this.clearSeries(room);
    this.broadcastRoomState(room);
  }

  private clearSeries(room: Room) {
    room.seriesMatchCount = 0;
    room.seriesRecords.clear();
    room.seriesRoster = undefined;
  }

  private prepareSeries(room: Room) {
    if (!room.config.seriesLength) return;
    const roster = room.players.map(p => p.id + '/' + (room.config.mode === 'team' ? p.teamId : 'ffa')).sort().join(',');
    if (roster !== room.seriesRoster || this.buildSeriesState(room)?.winnerKey) this.clearSeries(room);
    room.seriesRoster = roster;
  }

  private prepareNextArena(room: Room, forRound: number): ArenaPreview {
    const chaosArenas = this.hasMutator(room, 'chaos_arenas');
    if (chaosArenas) {
      room.mazeDeck = room.mazeDeck.filter((id) => getArenaRuleConfig(id).ruleId !== 'classic');
    }
    if (room.mazeDeck.length === 0) {
      const pool = chaosArenas
        ? MAZES.filter((m) => getArenaRuleConfig(m.id).ruleId !== 'classic').map((m) => m.id)
        : MAZES.map((m) => m.id);
      room.mazeDeck = shuffle(pool);
    }

    // Avoid consecutive identical special rules and immediate maze repeats across reshuffles
    let pickIdx = room.mazeDeck.length - 1;
    const prevRule = room.lastRuleId;
    const prevMaze = room.currentMazeId;
    const isForbidden = (mazeId: number): boolean => {
      if (prevMaze !== undefined && mazeId === prevMaze) return true;
      if (prevRule && prevRule !== 'classic') {
        return getArenaRuleConfig(mazeId).ruleId === prevRule;
      }
      return false;
    };

    if (isForbidden(room.mazeDeck[pickIdx])) {
      for (let i = room.mazeDeck.length - 2; i >= 0; i--) {
        if (!isForbidden(room.mazeDeck[i])) {
          pickIdx = i;
          break;
        }
      }
    }

    const [mazeId] = room.mazeDeck.splice(pickIdx, 1);
    const preview = buildArenaPreview(mazeId, forRound);
    room.nextArena = preview;
    room.lastRuleId = preview.ruleId;
    return preview;
  }

  private enterPrepPhase(room: Room): void {
    room.phaseGeneration++;
    const gen = room.phaseGeneration;
    if (room.phaseTimer) clearTimeout(room.phaseTimer);
    this.clearEarlyAdvanceTimer(room);
    if (room.simInterval) clearInterval(room.simInterval);
    room.phaseTimer = null;
    room.simInterval = null;
    this.clearIdleTimer(room);

    room.round++;
    const targetRound = room.round;
    if (!room.nextArena || room.nextArena.announcedForRound !== targetRound) {
      this.prepareNextArena(room, targetRound);
    }
    room.phase = 'prep';
    room.prepFastStartLocked = false;
    room.sim = null;
    room.battleLingerRemaining = 0;
    room.postBattleBanner = undefined;
    room.lastPrivateDigest.clear();

    // Pre-assign deterministic spawns for this round's maze so prep, reconnect, and battle frame 0 match exactly!
    const prepMaze = MAZE_BY_ID[room.nextArena!.mazeId] ?? MAZES[0];
    room.currentMazeId = prepMaze.id;
    const aliveForSpawns = room.players.filter((p) => p.aliveInMatch);
    const assignedPrepSpawns = assignParticipantSpawns(prepMaze, room.config.mode, aliveForSpawns);
    if (this.trial?.swapSpawns) assignedPrepSpawns.reverse();
    room.roundSpawns = aliveForSpawns.map((p, idx) => {
      const sp = assignedPrepSpawns[idx];
      return {
        playerId: p.id,
        name: p.name,
        color:
          room.config.mode === 'team' && p.teamId !== null
            ? (TEAM_META[p.teamId]?.color ?? p.color)
            : p.color,
        teamId: p.teamId,
        posterId: p.posterId,
        x: Math.round(sp.x * 10) / 10,
        y: Math.round(sp.y * 10) / 10,
        angle: Math.round(sp.angle * 1000) / 1000,
        isBot: p.isBot,
        aliveInMatch: p.aliveInMatch,
      };
    });

    const aliveConnectedHumans = room.players.filter(
      (p) => !p.isBot && p.aliveInMatch && p.connected,
    );
    const pace = getPacePreset(room.config.pace);
    const effectivePrepSec =
      targetRound === 1 &&
      room.config.pace === 'turbo' &&
      room.config.prepDurationSec === pace.defaultPrepSec
        ? pace.r1PrepSec
        : room.config.prepDurationSec;
    const prepMs =
      aliveConnectedHumans.length === 0
        ? 2000
        : effectivePrepSec * 1000;
    room.phaseEndsAt = Date.now() + prepMs;

    // Generate R2+ unified single-slot Round Tactical Module offers (2-pick-1, underdogs 3-pick-1)
    const aliveStandings = room.players
      .filter((p) => p.aliveInMatch)
      .map((p) => ({
        id: p.id,
        commanderHp:
          room.config.mode === 'team' && p.teamId !== null
            ? (room.teams.find((t) => t.teamId === p.teamId)?.commanderHp ?? p.commanderHp)
            : p.commanderHp,
        totalPointsEarned: p.totalPointsEarned,
      }));
    const prepRuleId = room.nextArena?.ruleId ?? 'classic';
    room.activeBounty = this.evaluateLeaderBounty(room);
    const isMirrorR1 = targetRound === 1 && this.hasMutator(room, 'mirror_opening');
    const sharedMirrorAttrs = isMirrorR1 ? this.generateMirrorOpeningAttrs() : null;
    const isTacticalNight = this.hasMutator(room, 'tactical_night');

    for (const p of room.players) {
      p.ready = p.isBot || !p.aliveInMatch;
      p.buildVersion++;
      p.lastAckOpId = undefined;
      if (sharedMirrorAttrs && p.aliveInMatch) {
        p.attributes = { ...sharedMirrorAttrs };
        p.lockedAttributes = { ...sharedMirrorAttrs };
        p.totalPointsEarned = Math.max(p.totalPointsEarned, computeBuildPointCost(sharedMirrorAttrs));
      }
      if ((targetRound >= 2 || isTacticalNight) && p.aliveInMatch) {
        const underdog = isTacticalNight ? true : isUnderdogForModules(p.id, aliveStandings);
        p.isUnderdogOffer = !isTacticalNight && underdog;
        p.offeredModules = generateModuleOffers(
          targetRound,
          prepRuleId,
          p.id,
          underdog,
          room.code,
          isTacticalNight,
        );
        p.selectedModule = null;
      } else {
        p.isUnderdogOffer = false;
        p.offeredModules = undefined;
        p.selectedModule = null;
      }
      if (!p.isBot && p.aliveInMatch && p.draftStrategy) {
        p.strategy = { ...p.draftStrategy };
        p.draftStrategy = undefined;
      }
      if (p.isBot && p.aliveInMatch) {
        this.runBotPrep(room, p);
      }
    }

    this.broadcastRoomState(room);

    // Absolute hard deadline timer (never overwritten by early ready countdown)
    room.phaseTimer = setTimeout(() => {
      if (
        this.rooms.get(room.code) !== room ||
        room.phase !== 'prep' ||
        room.phaseGeneration !== gen ||
        room.round !== targetRound
      ) {
        return;
      }
      this.enterBattlePhase(room);
    }, prepMs);
  }

  private allocateBotPoints(
    baseAttrs: Attributes,
    totalPoints: number,
    weights: Record<(typeof ATTR_KEYS)[number], number>,
    isOpeningRound: boolean,
    opts?: {
      difficulty?: AiDifficulty;
      reservePoints?: number;
      snapToThresholds?: boolean;
    },
  ): Attributes {
    const difficulty = normalizeAiDifficulty(opts?.difficulty ?? GAME_CONSTANTS.DEFAULT_AI_DIFFICULTY);
    const reserve = Math.max(0, opts?.reservePoints ?? 0);
    const snapToThresholds =
      opts?.snapToThresholds ??
      (difficulty === 'high' || difficulty === 'xhigh' || difficulty === 'ultra');
    const attrs: Attributes = { ...baseAttrs };
    let available = Math.max(0, totalPoints - computeBuildPointCost(attrs) - reserve);

    const canRaiseTo = (k: (typeof ATTR_KEYS)[number], target: number): boolean => {
      if (target > GAME_CONSTANTS.MAX_ATTR_LEVEL) return false;
      if (target >= 9 && attrs[k] < 9 && countHofLines(attrs) >= GAME_CONSTANTS.MAX_HOF_LINES) {
        return false;
      }
      return getAttrCostDelta(attrs[k], target) <= available;
    };

    if (difficulty === 'low') {
      while (available > 0) {
        let bestKey: (typeof ATTR_KEYS)[number] | null = null;
        let bestCost = 0;
        let bestScore = -Infinity;
        for (const k of ATTR_KEYS) {
          const next = attrs[k] + 1;
          if (!canRaiseTo(k, next)) continue;
          const cost = getAttrLevelStepCost(next);
          const score = weights[k] * 6 + Math.random() * 16;
          if (score > bestScore) {
            bestScore = score;
            bestKey = k;
            bestCost = cost;
          }
        }
        if (!bestKey || bestCost <= 0) break;
        attrs[bestKey]++;
        available -= bestCost;
      }
      return attrs;
    }

    // Pro / All-Star / HoF: threshold-aware allocation under 1/2/3 tiered cost & max-2 HoF cap
    if (snapToThresholds) {
      let bought = true;
      while (bought && available > 0) {
        bought = false;
        let bestKey: (typeof ATTR_KEYS)[number] | null = null;
        let bestTarget = 0;
        let bestCost = 0;
        let bestScore = -Infinity;

        for (const k of ATTR_KEYS) {
          const cur = attrs[k];
          if (cur >= 9) continue;
          const w = weights[k];
          if (w <= 0) continue;
          const nextTh = cur < 3 ? 3 : cur < 6 ? 6 : 9;
          if (isOpeningRound && nextTh >= 9) continue;
          if (!canRaiseTo(k, nextTh)) continue;
          const cost = getAttrCostDelta(cur, nextTh);

          let score = w * 14 - cost * 1.1 + Math.random() * 3;
          if (nextTh === 9 && !isOpeningRound && w >= 4) score += 24;
          else if (nextTh === 6 && w >= 3) score += 12;
          else if (nextTh === 3 && w >= 2) score += 8;

          if (score > bestScore) {
            bestScore = score;
            bestKey = k;
            bestTarget = nextTh;
            bestCost = cost;
          }
        }

        if (bestKey && bestCost > 0) {
          attrs[bestKey] = bestTarget;
          available -= bestCost;
          bought = true;
        }
      }

      if (!isOpeningRound && available >= 3) {
        const utilityFallbackOrder: Array<(typeof ATTR_KEYS)[number]> = [
          'armor',
          'firepower',
          'mobility',
          'sustain',
          'fireRate',
          'precision',
          'emp',
          'engineering',
          'ballistics',
          'tactics',
        ];
        let boughtFallback = true;
        while (boughtFallback && available >= 3) {
          boughtFallback = false;
          for (const k of utilityFallbackOrder) {
            const cur = attrs[k];
            if (cur >= 9) continue;
            const nextTh = cur < 3 ? 3 : cur < 6 ? 6 : 9;
            if (!canRaiseTo(k, nextTh)) continue;
            const cost = getAttrCostDelta(cur, nextTh);
            attrs[k] = nextTh;
            available -= cost;
            boughtFallback = true;
            break;
          }
        }
      }
      if (!isOpeningRound && available >= 3) {
        const capCandidates = [...ATTR_KEYS]
          .filter((k) => attrs[k] === 9)
          .sort((a, b) => weights[b] - weights[a]);
        for (const k of capCandidates) {
          const stepCost = getAttrLevelStepCost(10);
          if (available < stepCost) break;
          attrs[k] = 10;
          available -= stepCost;
        }
      }
      return attrs;
    }

    // Pro: prioritizes reachable 3/6 thresholds under tiered cost & max-2 HoF cap
    while (available > 0) {
      let bestKey: (typeof ATTR_KEYS)[number] | null = null;
      let bestCost = 0;
      let bestScore = -Infinity;

      for (const k of ATTR_KEYS) {
        const cur = attrs[k];
        const next = cur + 1;
        if (!canRaiseTo(k, next)) continue;
        const stepCost = getAttrLevelStepCost(next);
        const w = weights[k];
        let score = w * 10 + Math.random() * 6;

        const nextTh = cur < 3 ? 3 : cur < 6 ? 6 : cur < 9 ? 9 : null;
        if (nextTh !== null && w >= 2 && canRaiseTo(k, nextTh)) {
          const needed = getAttrCostDelta(cur, nextTh);
          score += Math.max(0, (10 - needed) * 2.5);
        }

        if (isOpeningRound && cur >= 6) {
          score -= 32;
        }
        if (cur >= 9) {
          score -= 32;
        }

        if (score > bestScore) {
          bestScore = score;
          bestKey = k;
          bestCost = stepCost;
        }
      }
      if (!bestKey || bestCost <= 0) break;
      if (!isOpeningRound && available <= 2 && attrs[bestKey] % 3 === 0) {
        break;
      }
      attrs[bestKey]++;
      available -= bestCost;
    }

    return attrs;
  }

  private runBotPrep(room: Room, bot: InternalPlayer): void {
    const persona = AI_PERSONAS[bot.botPersona ?? 'balanced_tactician'];
    const diff = room.config.aiDifficulty;

    const hp =
      room.config.mode === 'team' && bot.teamId !== null
        ? (room.teams.find((t) => t.teamId === bot.teamId)?.commanderHp ?? bot.commanderHp)
        : bot.commanderHp;

    const isOpeningRound = room.round === 1;
    const unspentNow = Math.max(0, bot.totalPointsEarned - computeBuildPointCost(bot.attributes));
    const unit = GAME_CONSTANTS.INTEREST_UNIT;
    const maxBank = unit * GAME_CONSTANTS.INTEREST_MAX;

    const baseWeights: Record<(typeof ATTR_KEYS)[number], number> = { ...persona.weights };
    if (
      persona.id === 'aggressive_shooter' &&
      bot.attributes.armor < 3 &&
      Math.random() < 0.55
    ) {
      baseWeights.armor = 4;
    }

    // Start each round from persona baseline strategy, then apply lightweight arena adaptation for medium+
    bot.strategy = { ...persona.strategy };
    const nextRule = room.nextArena?.ruleId ?? 'classic';
    if (diff !== 'low') {
      if (nextRule === 'absorber_walls') {
        if (bot.strategy.engageStance === 'ricochet') {
          bot.strategy.engageStance =
            bot.attributes.firepower >= 6 || bot.attributes.armor >= 6 ? 'rush' : 'kite';
        }
        baseWeights.ballistics = Math.max(1, baseWeights.ballistics - 2);
        baseWeights.firepower = Math.min(5, baseWeights.firepower + 1);
        baseWeights.precision = Math.min(5, baseWeights.precision + 1);
      } else if (nextRule === 'overload_zones') {
        if (bot.strategy.engageStance === 'stealth' && bot.strategy.primaryGoal === 'capture') {
          bot.strategy.engageStance = 'kite';
        }
        if (bot.attributes.mobility < 3) {
          baseWeights.mobility = Math.min(5, baseWeights.mobility + 1);
        }
      } else if (nextRule === 'fragile_walls') {
        // Fragile walls open mid-battle corridors: discourage pure stealth camping
        if (bot.strategy.engageStance === 'stealth') {
          bot.strategy.engageStance = bot.attributes.firepower >= 6 ? 'rush' : 'kite';
        }
        baseWeights.firepower = Math.min(5, baseWeights.firepower + 1);
      } else if (nextRule === 'one_way_portals') {
        // Portals enable flank steals & escapes: lean toward objective pressure / mobility
        if (bot.strategy.primaryGoal === 'balanced' && Math.random() < 0.5) {
          bot.strategy.primaryGoal = 'capture';
        }
        if (bot.attributes.mobility < 3) {
          baseWeights.mobility = Math.min(5, baseWeights.mobility + 1);
        }
      } else if (nextRule === 'boost_pads') {
        // Boost pads favor fast mid-map contests and corridor intercepts
        if (bot.strategy.engageStance === 'ricochet' && Math.random() < 0.45) {
          bot.strategy.engageStance = 'kite';
        }
        baseWeights.fireRate = Math.min(5, baseWeights.fireRate + 1);
      }
    }

    // Ultra reads publicly observed 3-round opponent clues to counter dominant threats
    if (diff === 'ultra' && room.recentPublicClues.length > 0) {
      const oppClues = room.recentPublicClues.filter((c) => c.targetId !== bot.id);
      if (oppClues.some((c) => c.tag.includes('破墙') || c.tag.includes('拆墙') || c.tag.includes('高爆'))) {
        baseWeights.armor = Math.min(5, baseWeights.armor + 1);
      }
      if (
        oppClues.some(
          (c) =>
            c.tag.includes('磁吸') ||
            c.tag.includes('折射') ||
            c.tag.includes('几何') ||
            c.tag.includes('狙击'),
        )
      ) {
        baseWeights.mobility = Math.min(5, baseWeights.mobility + 1);
      }
    }

    // Select a Round Tactical Module when offered (R2+)
    if (bot.offeredModules && bot.offeredModules.length > 0) {
      if (diff === 'low') {
        bot.selectedModule =
          Math.random() < 0.5
            ? bot.offeredModules[Math.floor(Math.random() * bot.offeredModules.length)]
            : null;
      } else {
        let bestMod = bot.offeredModules[0];
        let bestModScore = -Infinity;
        for (const modId of bot.offeredModules) {
          let s = 10 + Math.random() * 2;
          if (modId === 'underdog_aegis' || modId === 'last_stand_surge' || modId === 'underdog_counter') {
            s += 9; // Strong comeback priority when trailing
          }
          if (modId === 'overload_insulation' && nextRule === 'overload_zones') {
            s += bot.strategy.primaryGoal === 'capture' ? 8 : 5;
          }
          if (modId === 'direct_calibrator' && nextRule === 'absorber_walls') {
            s += bot.attributes.firepower >= 3 || bot.attributes.precision >= 3 ? 7 : 4;
          }
          if (modId === 'portal_phase_guard' && nextRule === 'one_way_portals') s += 6;
          if (modId === 'fragile_breach' && nextRule === 'fragile_walls') s += 6;
          if (modId === 'boost_stabilizer' && nextRule === 'boost_pads') s += 6;
          if (modId === 'opening_aegis') s += hp <= 40 ? 7 : 5;
          if (modId === 'emergency_repair') s += bot.attributes.armor >= 3 ? 6 : 4;
          if (modId === 'pickup_radar') s += bot.strategy.primaryGoal === 'capture' ? 7 : 4;
          if (modId === 'capture_siphon') s += bot.strategy.primaryGoal === 'capture' ? 7 : 3;
          if (s > bestModScore) {
            bestModScore = s;
            bestMod = modId;
          }
        }
        bot.selectedModule = bestMod;
      }
    }

    // Configure symmetric Commander Order for medium+ bots (low leaves auto-trigger off)
    if (diff === 'low') {
      bot.commanderOrder = { orderId: 'emergency_retreat', autoTrigger: false };
    } else {
      let botOrder: CommanderOrderId = 'emergency_retreat';
      if (nextRule === 'overload_zones' || hp <= 40) {
        botOrder = 'emergency_retreat';
      } else if (
        bot.strategy.primaryGoal === 'capture' ||
        bot.botPersona === 'checkpoint_rat' ||
        bot.botPersona === 'turret_engineer'
      ) {
        botOrder = 'all_out_contest';
      } else if (
        bot.strategy.primaryGoal === 'hunt' ||
        bot.botPersona === 'aggressive_shooter' ||
        bot.botPersona === 'vampire_brawler' ||
        bot.botPersona === 'sniper_precision'
      ) {
        botOrder = 'focus_fire';
      } else {
        botOrder = nextRule === 'boost_pads' ? 'all_out_contest' : 'emergency_retreat';
      }
      bot.commanderOrder = { orderId: botOrder, autoTrigger: true };
    }

    // Bounty target adaptation for hunter bots when Leader Bounty is active
    if (
      diff !== 'low' &&
      room.activeBounty &&
      room.activeBounty.targetId !== bot.id &&
      (bot.strategy.primaryGoal === 'hunt' ||
        bot.botPersona === 'aggressive_shooter' ||
        bot.botPersona === 'sniper_precision' ||
        bot.botPersona === 'vampire_brawler')
    ) {
      bot.strategy.targetPriority = 'bounty';
    }
    if (diff !== 'low' && nextRule === 'energy_canisters' && bot.strategy.engageStance === 'rush' && hp <= 45) {
      bot.strategy.engageStance = 'kite';
    }

    // Mirror Opening R1: keep the shared 12pt mirror build locked; only adapt brain/module/order
    if (room.round === 1 && this.hasMutator(room, 'mirror_opening')) {
      return;
    }

    // Short-cycle interest banking (unit=6, maxBank=18 -> +3/round):
    let reservePoints = 0;
    if (!isOpeningRound && diff === 'high') {
      if (hp >= 50 && room.round <= 5) {
        if (room.round >= 3 && unspentNow >= unit * 2) reservePoints = unit * 2;
        else if (unspentNow >= unit) reservePoints = unit;
      }
    } else if (!isOpeningRound && (diff === 'xhigh' || diff === 'ultra')) {
      const healthyOrControlledLoss = hp >= 50 || (bot.lossStreak >= 2 && hp >= 36);
      if (healthyOrControlledLoss && room.round <= 6) {
        const targetBank =
          room.round === 2 ? unit : room.round === 3 ? unit * 2 : maxBank;
        const maxAchievableBank = Math.floor(unspentNow / unit) * unit;
        reservePoints = Math.min(targetBank, maxAchievableBank);
      } else if (hp >= 65 && room.round >= 7 && unspentNow >= unit * 2) {
        reservePoints = unit * 2;
      }
    }

    // Smart bot respec: low never uses respec coupons; medium+ pivot when low HP
    const allowRespec = diff !== 'low';
    const respecHpThreshold =
      diff === 'ultra' ? 52 : diff === 'xhigh' ? 48 : diff === 'high' ? 45 : 38;
    if (allowRespec && bot.respecCoupons > 0 && hp < respecHpThreshold && room.round >= 3) {
      const pivotWeights: Record<(typeof ATTR_KEYS)[number], number> = {
        ...baseWeights,
        armor: Math.min(5, Math.max(4, baseWeights.armor + 2)),
        sustain: Math.min(5, Math.max(3, baseWeights.sustain + 2)),
        mobility: Math.min(4, Math.max(3, baseWeights.mobility + 1)),
      };
      const candidatePivot = this.allocateBotPoints(
        DEFAULT_ATTRIBUTES(),
        bot.totalPointsEarned,
        pivotWeights,
        false,
        { difficulty: diff, reservePoints: 0, snapToThresholds: diff !== 'medium' },
      );
      const actuallyMovesLocked = ATTR_KEYS.some(
        (k) => candidatePivot[k] < bot.lockedAttributes[k],
      );
      const changesBadgeTier = ATTR_KEYS.some((k) => {
        const prevTier = Math.floor(bot.attributes[k] / 3);
        const nextTier = Math.floor(candidatePivot[k] / 3);
        return prevTier !== nextTier;
      });

      bot.strategy = {
        ...persona.strategy,
        engageStance: persona.strategy.engageStance === 'rush' ? 'kite' : persona.strategy.engageStance,
        lowHpReaction: 'survive',
      };

      if (actuallyMovesLocked && changesBadgeTier) {
        bot.respecCoupons--;
        bot.lockedAttributes = DEFAULT_ATTRIBUTES();
        bot.attributes = candidatePivot;
        return;
      }
    }

    bot.attributes = this.allocateBotPoints(
      bot.attributes,
      bot.totalPointsEarned,
      baseWeights,
      isOpeningRound,
      {
        difficulty: diff,
        reservePoints,
        snapToThresholds: diff === 'high' || diff === 'xhigh' || diff === 'ultra',
      },
    );
  }

  updateBuild(
    socketId: string,
    attributes: Attributes,
    strategy: BrainStrategy,
    round?: number,
    opId?: string,
  ): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'prep' || !player.aliveInMatch) return;
    if (room.prepFastStartLocked) {
      this.sendRoomStateToPlayer(room, player);
      return;
    }
    if (round !== undefined && round !== room.round) {
      this.sendRoomStateToPlayer(room, player);
      return;
    }

    if (!attributes || typeof attributes !== 'object' || !strategy || typeof strategy !== 'object') {
      this.broadcaster.sendError(socketId, '构筑数据格式无效');
      this.sendRoomStateToPlayer(room, player);
      return;
    }

    // Strict integer validation against lockedAttributes and totalPointsEarned
    const isMirrorLocked = room.round === 1 && this.hasMutator(room, 'mirror_opening');
    const sanitized: Attributes = DEFAULT_ATTRIBUTES();
    for (const k of ATTR_KEYS) {
      const raw = (attributes as Record<string, unknown>)[k];
      if (typeof raw !== 'number' || !Number.isInteger(raw)) {
        this.broadcaster.sendError(socketId, '属性点数必须为有效整数');
        this.sendRoomStateToPlayer(room, player);
        return;
      }
      if (isMirrorLocked) {
        sanitized[k] = player.lockedAttributes[k];
        continue;
      }
      const minAllowed = player.lockedAttributes[k];
      if (raw < minAllowed || raw > GAME_CONSTANTS.MAX_ATTR_LEVEL) {
        this.broadcaster.sendError(socketId, '属性点数无效（已锁定的点数需使用洗点券重置）');
        this.sendRoomStateToPlayer(room, player);
        return;
      }
      sanitized[k] = raw;
    }

    if (countHofLines(sanitized) > GAME_CONSTANTS.MAX_HOF_LINES) {
      this.broadcaster.sendError(
        socketId,
        `每辆坦克最多同时激活 ${GAME_CONSTANTS.MAX_HOF_LINES} 条名人堂紫章路线（可用洗点券转型）`,
      );
      this.sendRoomStateToPlayer(room, player);
      return;
    }

    if (computeBuildPointCost(sanitized) > player.totalPointsEarned) {
      this.broadcaster.sendError(socketId, '分配点数超出当前可用上限');
      this.sendRoomStateToPlayer(room, player);
      return;
    }

    if (
      !VALID_STRATEGY_VALUES.primaryGoal.has(strategy.primaryGoal) ||
      !VALID_STRATEGY_VALUES.engageStance.has(strategy.engageStance) ||
      !VALID_STRATEGY_VALUES.targetPriority.has(strategy.targetPriority) ||
      !VALID_STRATEGY_VALUES.lowHpReaction.has(strategy.lowHpReaction) ||
      !VALID_STRATEGY_VALUES.teamSynergy.has(strategy.teamSynergy)
    ) {
      this.broadcaster.sendError(socketId, '坦克大脑策略选项无效');
      this.sendRoomStateToPlayer(room, player);
      return;
    }

    const wasReady = player.ready;
    player.attributes = sanitized;
    player.strategy = {
      primaryGoal: strategy.primaryGoal,
      engageStance: strategy.engageStance,
      targetPriority: strategy.targetPriority,
      lowHpReaction: strategy.lowHpReaction,
      teamSynergy: strategy.teamSynergy,
    };
    player.buildVersion++;
    player.lastAckOpId = opId;

    if (wasReady) {
      player.ready = false;
      this.syncPrepReadyTimer(room);
      this.broadcastRoomState(room);
    } else {
      // Send private update only to this player (keep secret from opponents!)
      this.sendRoomStateToPlayer(room, player);
    }
  }

  useRespecCoupon(socketId: string, round?: number, opId?: string): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'prep' || !player.aliveInMatch) return;
    if (room.prepFastStartLocked) {
      this.sendRoomStateToPlayer(room, player);
      return;
    }
    if (round !== undefined && round !== room.round) {
      this.sendRoomStateToPlayer(room, player);
      return;
    }
    if (opId && player.processedRespecOpIds.has(opId)) {
      this.sendRoomStateToPlayer(room, player);
      return;
    }
    if (player.respecCoupons <= 0) {
      this.broadcaster.sendError(socketId, '没有可用的洗点券');
      this.sendRoomStateToPlayer(room, player);
      return;
    }

    const wasReady = player.ready;
    player.respecCoupons--;
    player.lockedAttributes = DEFAULT_ATTRIBUTES();
    player.attributes = DEFAULT_ATTRIBUTES();
    player.ready = false;
    player.buildVersion++;
    player.lastAckOpId = opId;
    if (opId) {
      player.processedRespecOpIds.add(opId);
    }

    this.syncPrepReadyTimer(room);

    // Silent secret respec: never leak coupon usage to opponents
    if (wasReady) {
      this.broadcastRoomState(room);
    } else {
      this.sendRoomStateToPlayer(room, player);
    }
  }

  commitRespecDraft(
    socketId: string,
    attributes: Attributes,
    strategy: BrainStrategy,
    round?: number,
    opId?: string,
  ): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'prep' || !player.aliveInMatch) return;
    if (room.prepFastStartLocked) {
      this.sendRoomStateToPlayer(room, player);
      return;
    }
    if (round !== undefined && round !== room.round) {
      this.sendRoomStateToPlayer(room, player);
      return;
    }
    if (opId && player.processedRespecOpIds.has(opId)) {
      this.sendRoomStateToPlayer(room, player);
      return;
    }
    if (player.respecCoupons <= 0) {
      this.broadcaster.sendError(socketId, '没有可用的洗点券');
      this.sendRoomStateToPlayer(room, player);
      return;
    }

    const sanitized: Attributes = DEFAULT_ATTRIBUTES();
    for (const k of ATTR_KEYS) {
      const raw = (attributes as Record<string, unknown>)[k];
      if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0 || raw > GAME_CONSTANTS.MAX_ATTR_LEVEL) {
        this.broadcaster.sendError(socketId, '洗点草稿属性点数无效');
        this.sendRoomStateToPlayer(room, player);
        return;
      }
      sanitized[k] = raw;
    }
    if (countHofLines(sanitized) > GAME_CONSTANTS.MAX_HOF_LINES) {
      this.broadcaster.sendError(
        socketId,
        `每辆坦克最多同时激活 ${GAME_CONSTANTS.MAX_HOF_LINES} 条名人堂紫章路线`,
      );
      this.sendRoomStateToPlayer(room, player);
      return;
    }
    if (computeBuildPointCost(sanitized) > player.totalPointsEarned) {
      this.broadcaster.sendError(socketId, '洗点草稿分配点数超出可用上限');
      this.sendRoomStateToPlayer(room, player);
      return;
    }
    if (
      !VALID_STRATEGY_VALUES.primaryGoal.has(strategy.primaryGoal) ||
      !VALID_STRATEGY_VALUES.engageStance.has(strategy.engageStance) ||
      !VALID_STRATEGY_VALUES.targetPriority.has(strategy.targetPriority) ||
      !VALID_STRATEGY_VALUES.lowHpReaction.has(strategy.lowHpReaction) ||
      !VALID_STRATEGY_VALUES.teamSynergy.has(strategy.teamSynergy)
    ) {
      this.broadcaster.sendError(socketId, '坦克大脑策略选项无效');
      this.sendRoomStateToPlayer(room, player);
      return;
    }

    const wasReady = player.ready;
    player.respecCoupons--;
    player.lockedAttributes = DEFAULT_ATTRIBUTES();
    player.attributes = sanitized;
    player.strategy = {
      primaryGoal: strategy.primaryGoal,
      engageStance: strategy.engageStance,
      targetPriority: strategy.targetPriority,
      lowHpReaction: strategy.lowHpReaction,
      teamSynergy: strategy.teamSynergy,
    };
    player.ready = false;
    player.buildVersion++;
    player.lastAckOpId = opId;
    if (opId) {
      player.processedRespecOpIds.add(opId);
    }

    this.syncPrepReadyTimer(room);

    // Silent secret respec: never leak coupon usage to opponents
    if (wasReady) {
      this.broadcastRoomState(room);
    } else {
      this.sendRoomStateToPlayer(room, player);
    }
  }

  selectTacticalModule(socketId: string, moduleId: string | null, round?: number): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'prep' || !player.aliveInMatch) return;
    if (room.prepFastStartLocked) {
      this.sendRoomStateToPlayer(room, player);
      return;
    }
    if (round !== undefined && round !== room.round) return;

    if (moduleId === null) {
      player.selectedModule = null;
      this.sendRoomStateToPlayer(room, player);
      return;
    }

    if (
      !ALL_TACTICAL_MODULE_IDS.has(moduleId as TacticalModuleId) ||
      !player.offeredModules?.includes(moduleId as TacticalModuleId)
    ) {
      this.broadcaster.sendError(socketId, '该战术模块不在本轮候选中');
      return;
    }

    player.selectedModule = moduleId as TacticalModuleId;
    this.sendRoomStateToPlayer(room, player);
  }

  setCommanderOrder(
    socketId: string,
    orderId: string,
    autoTrigger: boolean,
    round?: number,
  ): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'prep' || !player.aliveInMatch) return;
    if (room.prepFastStartLocked) {
      this.sendRoomStateToPlayer(room, player);
      return;
    }
    if (round !== undefined && round !== room.round) return;
    if (!isValidCommanderOrderId(orderId)) {
      this.broadcaster.sendError(socketId, '指挥官底牌类型无效');
      return;
    }
    player.commanderOrder = {
      orderId,
      autoTrigger: Boolean(autoTrigger),
    };
    this.sendRoomStateToPlayer(room, player);
  }

  triggerCommanderOrder(socketId: string): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'battle' || !room.sim) return;
    if (room.config.allowManualCommanderOrder === false) {
      this.broadcaster.sendError(socketId, '当前房间已设置为「仅自动触发」指挥官底牌');
      return;
    }
    const res = room.sim.requestCommanderOrder(player.id);
    if (!res.ok) {
      if (res.reason) {
        this.broadcaster.sendError(socketId, res.reason);
      }
      return;
    }
    this.pushBattlePrivateForPlayer(room, player, true);
  }

  triggerBattleHorn(socketId: string, doubleTap = false): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'battle' || !room.sim || !player.connected) return;

    const now = Date.now();
    const isSpectator = !player.aliveInMatch;
    const cooldownMs = isSpectator
      ? GAME_CONSTANTS.HORN_SPECTATOR_COOLDOWN_MS
      : GAME_CONSTANTS.HORN_COOLDOWN_MS;
    if (now - player.lastHornAtMs < cooldownMs) {
      return;
    }
    player.lastHornAtMs = now;

    const pos = room.sim.getTankPositionFor(player.id);
    const ownerKey =
      room.config.mode === 'team' && player.teamId !== null
        ? `team_${player.teamId}`
        : player.id;
    const isRoundWinnerInLinger =
      room.sim.finished &&
      room.sim.result?.winnerOwnerKey === ownerKey &&
      !isSpectator;

    let variant: HornVariant = 'normal';
    if (isRoundWinnerInLinger) {
      variant = 'victory';
    } else if (isSpectator || !pos || !pos.alive) {
      variant = 'glitch';
    } else if (doubleTap) {
      variant = 'double';
    }

    const event: BattleHornEvent = {
      id: room.nextHornEventId++,
      playerId: player.id,
      playerName: player.name,
      color:
        room.config.mode === 'team' && player.teamId !== null
          ? (TEAM_META[player.teamId]?.color ?? player.color)
          : player.color,
      variant,
      ...(pos ? { x: pos.x, y: pos.y } : {}),
      ...(isSpectator ? { isSpectator: true } : {}),
    };

    const recipients = room.players.filter((p) => !p.isBot && p.socketId && p.connected);
    if (recipients.length === 0) return;

    if (this.broadcaster.sendRaw) {
      const raw = JSON.stringify({ type: 'battle:horn', event });
      for (const r of recipients) {
        this.broadcaster.sendRaw(r.socketId!, raw);
      }
    } else if (this.broadcaster.sendBattleHorn) {
      for (const r of recipients) {
        this.broadcaster.sendBattleHorn(r.socketId!, event);
      }
    }
  }

  setReady(socketId: string, ready: boolean, round?: number, buildVersion?: number): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'prep' || !player.aliveInMatch) return;
    if (room.prepFastStartLocked) {
      // Once all active humans triggered 3s fast-start, ready state is locked until battle starts
      this.sendRoomStateToPlayer(room, player);
      return;
    }
    if (round !== undefined && round !== room.round) {
      this.sendRoomStateToPlayer(room, player);
      return;
    }
    if (ready && buildVersion !== undefined && buildVersion !== player.buildVersion) {
      this.sendRoomStateToPlayer(room, player);
      return;
    }

    player.ready = ready;
    this.syncPrepReadyTimer(room);
    this.broadcastRoomState(room);
  }

  setBattleDraftStrategy(socketId: string, strategy: BrainStrategy): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'battle' && room.phase !== 'round_end') return;
    if (!player.aliveInMatch) return;
    if (
      !strategy ||
      !VALID_STRATEGY_VALUES.primaryGoal.has(strategy.primaryGoal) ||
      !VALID_STRATEGY_VALUES.engageStance.has(strategy.engageStance) ||
      !VALID_STRATEGY_VALUES.targetPriority.has(strategy.targetPriority) ||
      !VALID_STRATEGY_VALUES.lowHpReaction.has(strategy.lowHpReaction) ||
      !VALID_STRATEGY_VALUES.teamSynergy.has(strategy.teamSynergy)
    ) {
      return;
    }
    player.draftStrategy = {
      primaryGoal: strategy.primaryGoal,
      engageStance: strategy.engageStance,
      targetPriority: strategy.targetPriority,
      lowHpReaction: strategy.lowHpReaction,
      teamSynergy: strategy.teamSynergy,
    };
    this.sendRoomStateToPlayer(room, player);
  }

  private syncPrepReadyTimer(room: Room): void {
    if (room.phase !== 'prep') {
      this.clearEarlyAdvanceTimer(room);
      return;
    }
    if (room.prepFastStartLocked) {
      return;
    }
    const activeHumans = room.players.filter(
      (p) => !p.isBot && p.aliveInMatch && p.connected,
    );
    const allReady = activeHumans.length > 0 && activeHumans.every((p) => p.ready);
    if (!allReady) {
      this.clearEarlyAdvanceTimer(room);
      return;
    }

    // Section 3.1: Once all online alive humans are ready, clamp remaining prep to at most 3s (never extend!)
    room.prepFastStartLocked = true;
    const now = Date.now();
    const remainingMs = Math.max(0, room.phaseEndsAt - now);
    if (remainingMs > GAME_CONSTANTS.PREP_FAST_START_MS) {
      const clampedMs = GAME_CONSTANTS.PREP_FAST_START_MS;
      room.phaseEndsAt = now + clampedMs;
      if (room.phaseTimer) clearTimeout(room.phaseTimer);
      const gen = room.phaseGeneration;
      const targetRound = room.round;
      room.phaseTimer = setTimeout(() => {
        if (
          this.rooms.get(room.code) !== room ||
          room.phase !== 'prep' ||
          room.phaseGeneration !== gen ||
          room.round !== targetRound
        ) {
          return;
        }
        this.enterBattlePhase(room);
      }, clampedMs);
    }
  }

  private enterBattlePhase(room: Room): void {
    if (room.phase !== 'prep') return;
    room.phaseGeneration++;
    if (room.phaseTimer) clearTimeout(room.phaseTimer);
    this.clearEarlyAdvanceTimer(room);
    room.phaseTimer = null;

    // Lock in every alive player's attributes AND lock their pre-battle unspent interest snapshot!
    for (const p of room.players) {
      if (p.aliveInMatch) {
        p.lockedAttributes = { ...p.attributes };
        const unspent = Math.max(0, p.totalPointsEarned - computeBuildPointCost(p.attributes));
        p.lockedInterestPoints = computeInterestPoints(unspent);
      } else {
        p.lockedInterestPoints = 0;
      }
    }

    // Consume the pre-announced arena strictly (never re-roll on battle start, reconnect, ready, or fast-forward)
    const activeArena =
      room.nextArena && room.nextArena.announcedForRound === room.round
        ? room.nextArena
        : this.prepareNextArena(room, room.round);
    const maze = MAZE_BY_ID[activeArena.mazeId] ?? MAZES[0];
    room.currentMazeId = maze.id;
    room.phase = 'battle';
    room.lastPrivateDigest.clear();
    room.phaseEndsAt = Date.now() + GAME_CONSTANTS.MAX_BATTLE_SEC * 1000;

    // Human tanks always use fixed high-baseline 'high' (former 'all_star') micro; room AI difficulty only governs bots
    const aliveList = room.players.filter((p) => p.aliveInMatch);
    const minPts = Math.min(...aliveList.map((p) => p.totalPointsEarned));
    const maxPts = Math.max(...aliveList.map((p) => p.totalPointsEarned));
    const ptsSpan = Math.max(1, maxPts - minPts);
    const participants: SimParticipant[] = aliveList.map((p) => ({
      id: p.id,
      name: p.name,
      color:
        room.config.mode === 'team' && p.teamId !== null
          ? (TEAM_META[p.teamId]?.color ?? p.color)
          : p.color,
      teamId: p.teamId,
      attributes: { ...p.attributes },
      strategy: this.trial?.uniformBrain ? DEFAULT_STRATEGY() : { ...p.strategy },
      aiDifficulty: p.isBot ? normalizeAiDifficulty(room.config.aiDifficulty) : 'high',
      economyRankRatio: maxPts === minPts ? 0.5 : (p.totalPointsEarned - minPts) / ptsSpan,
      tacticalModule: p.selectedModule ?? null,
      commanderOrder: cloneCommanderOrderConfig(p.commanderOrder),
      allowManualOrder: !p.isBot && room.config.allowManualCommanderOrder !== false,
    }));

    // Determine if this battle is a guaranteed-final duel (both remaining sides die on 2nd-place loss)
    const lethalSecondLoss = computeRoundHpLoss(room.round, 2);
    let isGuaranteedFinalDuel = false;
    if (room.config.mode === 'team') {
      const aliveTeams = room.teams.filter((t) => t.aliveInMatch);
      isGuaranteedFinalDuel =
        aliveTeams.length === 2 && aliveTeams.every((t) => t.commanderHp <= lethalSecondLoss);
    } else {
      const alivePlayers = room.players.filter((p) => p.aliveInMatch);
      isGuaranteedFinalDuel =
        alivePlayers.length === 2 && alivePlayers.every((p) => p.commanderHp <= lethalSecondLoss);
    }

    const preassignedSpawns = new Map<string, SpawnPoint>();
    for (const anchor of room.roundSpawns) {
      preassignedSpawns.set(anchor.playerId, {
        x: anchor.x,
        y: anchor.y,
        angle: anchor.angle,
      });
    }

    room.sim = new BattleSimulation(room.round, room.config.mode, maze, participants, {
      isGuaranteedFinalDuel,
      mutators: room.config.mutators ?? [],
      bountyTargetId: room.activeBounty?.targetId ?? null,
      tuning: this.trial,
      preassignedSpawns,
    });
    room.battleLingerRemaining = 0;
    room.postBattleBanner = undefined;
    this.broadcastRoomState(room);

    // Run 30 Hz authoritative simulation loop
    const tickRate = 30;
    const dt = 1 / tickRate;
    const battleGen = room.phaseGeneration;
    room.simInterval = setInterval(() => {
      if (
        this.rooms.get(room.code) !== room ||
        room.phase !== 'battle' ||
        room.phaseGeneration !== battleGen ||
        !room.sim
      ) {
        if (room.simInterval) clearInterval(room.simInterval);
        room.simInterval = null;
        return;
      }

      try {
        if (!room.sim.finished) {
          room.sim.step(dt);
          if (room.sim.finished && room.sim.result) {
            // Enter post-battle linger so final explosion & kill VFX finish cleanly
            const winnerKey = room.sim.result.winnerOwnerKey;
            let winnerName = '平局';
            let winnerColor = '#E11D48';
            if (room.config.mode === 'team') {
              const teamId = Number(winnerKey.replace('team_', ''));
              const team = room.teams.find((t) => t.teamId === teamId);
              if (team) {
                winnerName = team.name;
                winnerColor = team.color;
              }
            } else {
              const winnerPlayer = room.players.find((p) => p.id === winnerKey);
              if (winnerPlayer) {
                winnerName = winnerPlayer.name;
                winnerColor = winnerPlayer.color;
              }
            }
            const totalSec = GAME_CONSTANTS.BATTLE_END_LINGER_SEC;
            room.battleLingerRemaining = totalSec;
            room.postBattleBanner = {
              winnerName,
              winnerColor,
              reason:
                room.sim.result.durationSec >= GAME_CONSTANTS.MAX_BATTLE_SEC - 0.1
                  ? 'timeout'
                  : 'elimination',
              remainingSec: totalSec,
              totalSec,
            };
          }
        } else {
          room.sim.stepPostBattle(dt);
          room.battleLingerRemaining = Math.max(0, room.battleLingerRemaining - dt);
          if (room.postBattleBanner) {
            room.postBattleBanner = {
              ...room.postBattleBanner,
              remainingSec: Math.round(room.battleLingerRemaining * 100) / 100,
            };
          }
        }

        // Skip snapshot building & serialization entirely when no human sockets are connected
        const recipients = room.players.filter((p) => !p.isBot && p.socketId && p.connected);
        if (recipients.length > 0) {
          const rawSnap = room.sim.buildSnapshot(undefined, tickRate);
          const baseSnap = room.postBattleBanner
            ? { ...rawSnap, postBattleBanner: room.postBattleBanner }
            : rawSnap;

          // Serialize the shared 30Hz public snapshot ONCE for all human recipients
          if (this.broadcaster.sendRaw) {
            const serializedBaseMsg = JSON.stringify({
              type: 'battle:snapshot',
              snapshot: baseSnap,
            });
            for (const p of recipients) {
              this.broadcaster.sendRaw(p.socketId!, serializedBaseMsg);
            }
          } else {
            for (const p of recipients) {
              this.broadcaster.sendBattleSnapshot(p.socketId!, baseSnap);
            }
          }

          // Push low-frequency private battle state ONLY when a player's private slice changes
          for (const p of recipients) {
            this.pushBattlePrivateForPlayer(room, p, false);
          }
        }
        room.sim.flushVfx();

        if (room.sim.finished && room.battleLingerRemaining <= 0) {
          if (room.simInterval) clearInterval(room.simInterval);
          room.simInterval = null;
          room.postBattleBanner = undefined;
          this.finishBattle(room);
        }
      } catch (err) {
        console.error(
          JSON.stringify({
            event: 'battle_tick_error',
            roomCode: room.code,
            round: room.round,
            error: err instanceof Error ? err.message : String(err),
          }),
        );
        if (room.simInterval) clearInterval(room.simInterval);
        room.simInterval = null;
        room.sim = null;
        room.postBattleBanner = undefined;
        for (const p of room.players) {
          if (!p.isBot && p.socketId && p.connected) {
            this.broadcaster.sendError(p.socketId, '本回合演算发生异常，已安全返回大厅');
          }
        }
        room.phaseGeneration++;
        room.phase = 'lobby';
        room.round = 0;
        room.phaseEndsAt = 0;
        this.armIdleTimer(room);
        this.broadcastRoomState(room);
      }
    }, Math.round(1000 / tickRate));
  }

  private buildRevealed(p: InternalPlayer): RevealedBuild {
    return {
      attributes: { ...p.attributes },
      strategy: { ...p.strategy },
      archetypeTitle: generate2KArchetype(p.attributes),
      badges: getUnlockedBadges(p.attributes),
    };
  }

  private pushBattlePrivateForPlayer(room: Room, player: InternalPlayer, force: boolean): void {
    if (!room.sim || !player.socketId || !player.connected) return;
    if (!this.broadcaster.sendBattlePrivate) return;

    const hasProphet = player.aliveInMatch && player.attributes.tactics >= 9;
    const hints = hasProphet ? room.sim.getProphetHints(player.id) : undefined;
    const selfDeathRecap = player.aliveInMatch ? room.sim.getDeathRecapFor(player.id) : undefined;
    const selfIntentHint = player.aliveInMatch ? room.sim.getIntentHintFor(player.id) : undefined;
    const pickupRadarHint = player.aliveInMatch
      ? room.sim.getPickupRadarHintFor(player.id)
      : undefined;
    const modStatus = player.aliveInMatch ? room.sim.getActiveModuleStatusFor(player.id) : undefined;
    const orderState = player.aliveInMatch
      ? room.sim.getCommanderOrderState(player.id)
      : undefined;
    const selfVitals = player.aliveInMatch ? room.sim.getSelfVitalsFor(player.id) : undefined;

    const vitalsSig = selfVitals
      ? `${selfVitals.hp}/${selfVitals.maxHp}:${selfVitals.ammo}/${selfVitals.maxAmmo}:${selfVitals.shield}`
      : '';
    const prophetSig =
      hints && hints.length > 0
        ? hints
            .map((h) => `${h.kind}:${Math.round(h.x)},${Math.round(h.y)},${Math.round(h.inSec * 2)}`)
            .join('|')
        : '';
    const radarSig = pickupRadarHint
      ? `${pickupRadarHint.kind}:${Math.round(pickupRadarHint.x)},${Math.round(pickupRadarHint.y)},${Math.round(pickupRadarHint.inSec * 2)}`
      : '';
    const modSig = modStatus ? `${modStatus.moduleId ?? ''}:${modStatus.consumed ? 1 : 0}` : '';
    const orderSig = orderState
      ? `${orderState.orderId}:${orderState.used ? 1 : 0}:${orderState.canManualTrigger ? 1 : 0}:${orderState.triggeredBy ?? ''}:${Math.ceil(orderState.activeRemainingSec * 2)}`
      : '';
    const deathSig = selfDeathRecap ? `${selfDeathRecap.eliminatedAtSec}:${selfDeathRecap.cause}` : '';
    const digest = `${room.round}|${vitalsSig}|${selfIntentHint ?? ''}|${deathSig}|${prophetSig}|${radarSig}|${modSig}|${orderSig}`;

    if (!force && room.lastPrivateDigest.get(player.id) === digest) {
      return;
    }
    room.lastPrivateDigest.set(player.id, digest);

    const state: BattlePrivateState = {
      round: room.round,
      ...(selfVitals ? { selfVitals } : {}),
      ...(hints && hints.length > 0 ? { prophetHints: hints } : {}),
      ...(selfDeathRecap ? { selfDeathRecap } : {}),
      ...(selfIntentHint ? { selfIntentHint } : {}),
      ...(pickupRadarHint ? { pickupRadarHint } : {}),
      ...(modStatus
        ? { activeModule: modStatus.moduleId, activeModuleConsumed: modStatus.consumed }
        : {}),
      ...(orderState ? { commanderOrder: orderState } : {}),
    };
    this.broadcaster.sendBattlePrivate(player.socketId, state);
  }

  private streakBonus(count: number, won: boolean): number {
    const bonus = computeStreakBonus(count);
    return won ? Math.min(bonus, this.trial?.maxWinBonus ?? bonus) : bonus;
  }

  private finishBattle(room: Room): void {
    const sim = room.sim;
    if (!sim || !sim.result) return;
    const res = sim.result;

    // Order ownerKeys from Rank 1 (winner) to Rank N (first eliminated)
    const rankedKeys = [res.winnerOwnerKey, ...[...res.eliminationOrder].reverse()];
    // Deduplicate safety
    const uniqueRankedKeys = Array.from(new Set(rankedKeys));

    // Win/Loss streak cutoff: top floor(N / 2) factions win, remaining lose (2->1, 3->1, 4->2, 6->3, 8->4)
    const winCutoff = Math.max(1, Math.floor(uniqueRankedKeys.length / 2));

    // Compute per-player round scores & pick winning-side MVP (+2) and losing-side SVP (+1)
    const ownerRankMap = new Map<string, number>();
    uniqueRankedKeys.forEach((key, idx) => ownerRankMap.set(key, idx + 1));

    interface ScoreCandidate {
      player: InternalPlayer;
      rank: number;
      score: number;
      damage: number;
      kills: number;
    }

    const scoreCandidates: ScoreCandidate[] = [];
    for (const p of room.players) {
      const st = res.perPlayerStats[p.id];
      if (!st) continue;
      const ownerKey =
        room.config.mode === 'team' && p.teamId !== null ? `team_${p.teamId}` : p.id;
      const rank = ownerRankMap.get(ownerKey);
      if (rank === undefined) continue;
      scoreCandidates.push({
        player: p,
        rank,
        score: computeRoundScore(st.kills, st.assists, st.capturePoints),
        damage: st.damageDealt,
        kills: st.kills,
      });
    }

    const compareCandidate = (a: ScoreCandidate, b: ScoreCandidate) =>
      b.score - a.score || b.damage - a.damage || b.kills - a.kills || a.player.id.localeCompare(b.player.id);

    const winnerCandidates = scoreCandidates.filter((c) => c.rank === 1).sort(compareCandidate);
    const loserCandidates = scoreCandidates.filter((c) => c.rank > 1).sort(compareCandidate);

    const mvpCand = winnerCandidates[0] ?? null;
    const svpCand = loserCandidates[0] ?? null;
    const mvpPlayerId = mvpCand?.player.id ?? null;
    const svpPlayerId = svpCand?.player.id ?? null;

    const mvpInfo: RoundAwardInfo | undefined = mvpCand
      ? {
          playerId: mvpCand.player.id,
          playerName: mvpCand.player.name,
          color:
            room.config.mode === 'team' && mvpCand.player.teamId !== null
              ? (TEAM_META[mvpCand.player.teamId]?.color ?? mvpCand.player.color)
              : mvpCand.player.color,
          score: mvpCand.score,
          bonusPoints: (this.trial?.mvpPoints ?? GAME_CONSTANTS.MVP_BONUS_POINTS),
        }
      : undefined;

    const svpInfo: RoundAwardInfo | undefined = svpCand
      ? {
          playerId: svpCand.player.id,
          playerName: svpCand.player.name,
          color:
            room.config.mode === 'team' && svpCand.player.teamId !== null
              ? (TEAM_META[svpCand.player.teamId]?.color ?? svpCand.player.color)
              : svpCand.player.color,
          score: svpCand.score,
          bonusPoints: GAME_CONSTANTS.SVP_BONUS_POINTS,
        }
      : undefined;

    const placements: RoundPlacementEntry[] = [];

    if (room.config.mode === 'team') {
      uniqueRankedKeys.forEach((key, idx) => {
        const rank = idx + 1;
        const teamId = Number(key.replace('team_', ''));
        const team = room.teams.find((t) => t.teamId === teamId);
        if (!team) return;
        const members = room.players.filter((p) => p.teamId === teamId && p.aliveInMatch);

        const previousHp = team.commanderHp;
        const hpLost = computeRoundHpLoss(room.round, rank);
        team.commanderHp = Math.max(0, team.commanderHp - hpLost);
        const eliminatedNow = team.commanderHp <= 0 && team.aliveInMatch;
        if (eliminatedNow) {
          team.aliveInMatch = false;
        }

        const isWin = rank <= winCutoff;
        let teamKills = 0;
        let teamAssists = 0;
        let teamCaptures = 0;
        let teamCapturePts = 0;
        let teamChests = 0;
        let teamDamage = 0;
        let teamDamageTakenHp = 0;
        let teamDamageBlockedShield = 0;
        let teamWallsBroken = 0;
        let teamAssistCaptures = 0;
        let teamBastion = false;
        let teamSelfKill = false;
        let teamSelfSplash = false;

        for (const m of members) {
          const st = res.perPlayerStats[m.id];
          if (!st) continue;
          teamKills += st.kills;
          teamAssists += st.assists;
          teamCaptures += st.captures;
          teamCapturePts += st.capturePoints;
          teamChests += st.chests;
          teamDamage += st.damageDealt;
          teamDamageTakenHp += st.damageTakenHp;
          teamDamageBlockedShield += st.damageBlockedShield;
          teamWallsBroken += st.wallsBroken;
          teamAssistCaptures += st.teamAssistCaptures ?? 0;
          if (st.bastionTriggered) teamBastion = true;
          if (st.selfKilled) {
            teamSelfKill = true;
            if (st.deathCause === 'self_splash') teamSelfSplash = true;
          }
          m.killsTotal += st.kills;
          m.assistsTotal += st.assists;
          m.capturesTotal += st.captures;
          m.damageTotal += st.damageDealt;
          if (rank === 1) m.roundWinsTotal++;
          m.wallsBrokenTotal += st.wallsBroken;
          m.multiBounceKillsTotal += st.multiBounceKills;
          m.tripleRicochetKillsTotal += st.tripleRicochetKills;
          if (st.selfKilled) m.selfSuicidesTotal++;
          m.lowHpClutchTotal += st.lowHpClutchKills;
          if (st.decisiveClutch10Pct) m.decisiveClutch10PctAchieved = true;
          m.maxSingleRoundKills = Math.max(m.maxSingleRoundKills, st.kills);
          m.zoneControlSecTotal += st.zoneControlSec;
          m.hazardImpactTotal += st.hazardImpact;
          if (rank === 2) m.runnerUpRoundsTotal++;
          if (!room.config.respecChestForTeam && st.chests > 0) {
            m.respecCoupons += st.chests;
          }
        }

        // Update streak uniformly across team members & calculate individual interest + MVP/SVP payout
        let teamStreakCount = 0;
        const memberBreakdowns: RoundPlayerBreakdown[] = [];
        let teamAward: 'mvp' | 'svp' | undefined;
        let teamAwardPoints = 0;
        let teamInterestSample = 0;

        for (const m of members) {
          if (isWin) {
            m.winStreak++;
            m.lossStreak = 0;
          } else {
            m.lossStreak++;
            m.winStreak = 0;
          }
          const streakCount = isWin ? m.winStreak : m.lossStreak;
          if (isWin) m.maxWinStreakReached = Math.max(m.maxWinStreakReached, m.winStreak);
          teamStreakCount = Math.max(teamStreakCount, streakCount);
          const streakBonus = this.streakBonus(streakCount, isWin);
          const interestPts = m.lockedInterestPoints;
          m.lockedInterestPoints = 0;

          const award: 'mvp' | 'svp' | undefined =
            m.id === mvpPlayerId ? 'mvp' : m.id === svpPlayerId ? 'svp' : undefined;
          const awardPts =
            award === 'mvp'
              ? (this.trial?.mvpPoints ?? GAME_CONSTANTS.MVP_BONUS_POINTS)
              : award === 'svp'
                ? GAME_CONSTANTS.SVP_BONUS_POINTS
                : 0;
          if (award) {
            teamAward = award;
            teamAwardPoints += awardPts;
          }
          teamInterestSample = Math.max(teamInterestSample, interestPts);

          const basePts = getPacePreset(room.config.pace).baseRoundPoints;
          const st = res.perPlayerStats[m.id];
          const memberGained =
            basePts +
            interestPts +
            streakBonus +
            teamCapturePts +
            teamKills +
            awardPts;

          m.commanderHp = team.commanderHp;
          if (eliminatedNow) {
            m.aliveInMatch = false;
            if (m.eliminatedOrder === undefined) {
              m.eliminatedRound = room.round;
              m.eliminatedOrder = ++room.eliminationCounter;
            }
          }
          m.totalPointsEarned += memberGained;
          const memberChestsEarned = room.config.respecChestForTeam ? teamChests : (st?.chests ?? 0);
          if (room.config.respecChestForTeam && teamChests > 0) {
            m.respecCoupons += teamChests;
          }

          memberBreakdowns.push({
            playerId: m.id,
            playerName: m.name,
            color: team.color,
            kills: st?.kills ?? 0,
            assists: st?.assists ?? 0,
            captures: st?.captures ?? 0,
            capturePoints: st?.capturePoints ?? 0,
            chestsEarned: memberChestsEarned,
            damageDealt: st?.damageDealt ?? 0,
            damageTakenHp: st?.damageTakenHp ?? 0,
            damageBlockedShield: st?.damageBlockedShield ?? 0,
            damageTakenByCause: st?.damageTakenByCause,
            roundScore: computeRoundScore(st?.kills ?? 0, st?.assists ?? 0, st?.capturePoints ?? 0),
            pointsInterest: interestPts,
            pointsStreak: streakBonus,
            pointsAward: awardPts,
            pointsTotalGained: memberGained,
            award,
            streakKind: isWin ? 'win' : 'loss',
            streakCount,
            deathCause: st?.deathCause,
          });
        }

        const teamBasePts = getPacePreset(room.config.pace).baseRoundPoints;
        const teamStreakBonus = this.streakBonus(teamStreakCount, isWin);
        const teamSharedGained =
          teamBasePts + teamStreakBonus + teamCapturePts + teamKills;

        const highlights: string[] = [];
        if (teamBastion && rank === 1) highlights.push('不屈逆转');
        else if (teamBastion) highlights.push('触发不屈');
        if (teamAssistCaptures > 0) highlights.push(`协同打卡×${teamAssistCaptures}`);
        if (teamWallsBroken >= 2) highlights.push(`拆墙×${teamWallsBroken}`);
        if (teamCaptures >= 2) highlights.push('打卡狂魔');
        if (teamSelfKill) highlights.push(teamSelfSplash ? '高爆自伤' : '弹射乌龙');

        placements.push({
          rank,
          id: key,
          name: team.name,
          color: team.color,
          isTeam: true,
          previousHp,
          hpLost,
          remainingHp: team.commanderHp,
          eliminatedNow,
          pointsBase: teamBasePts,
          pointsInterest: 0,
          pointsStreak: teamStreakBonus,
          pointsCapture: teamCapturePts,
          pointsKill: teamKills,
          pointsAward: 0,
          pointsTotalGained: teamSharedGained,
          killsThisRound: teamKills,
          assistsThisRound: teamAssists,
          capturesThisRound: teamCaptures,
          chestsThisRound: teamChests,
          damageDealt: teamDamage,
          damageTakenHp: teamDamageTakenHp,
          damageBlockedShield: teamDamageBlockedShield,
          wallsBroken: teamWallsBroken,
          teamAssistCaptures,
          award: teamAward,
          streakKind: isWin ? 'win' : 'loss',
          streakCount: teamStreakCount,
          memberBreakdowns,
          highlights,
          revealedBuilds: eliminatedNow
            ? members.map((m) => ({
                playerId: m.id,
                playerName: m.name,
                color: m.color,
                build: this.buildRevealed(m),
              }))
            : undefined,
        });
      });
    } else {
      // FFA mode
      uniqueRankedKeys.forEach((playerId, idx) => {
        const rank = idx + 1;
        const p = room.players.find((x) => x.id === playerId);
        if (!p) return;
        const st = res.perPlayerStats[p.id] ?? {
          kills: 0,
          assists: 0,
          captures: 0,
          capturePoints: 0,
          chests: 0,
          damageDealt: 0,
          damageTakenHp: 0,
          damageBlockedShield: 0,
          damageTakenByCause: {} as Partial<Record<KillCause, number>>,
          wallsBroken: 0,
          teamAssistCaptures: 0,
          multiBounceKills: 0,
          tripleRicochetKills: 0,
          lowHpClutchKills: 0,
          decisiveClutch10Pct: false,
          zoneControlSec: 0,
          hazardImpact: 0,
          selfKilled: false,
          deathCause: undefined,
          bastionTriggered: false,
          aliveAtEnd: false,
          hpRemaining: 0,
        };

        const previousHp = p.commanderHp;
        const hpLost = computeRoundHpLoss(room.round, rank);
        p.commanderHp = Math.max(0, p.commanderHp - hpLost);
        const eliminatedNow = p.commanderHp <= 0 && p.aliveInMatch;
        if (eliminatedNow) {
          p.aliveInMatch = false;
          if (p.eliminatedOrder === undefined) {
            p.eliminatedRound = room.round;
            // Higher rank number = eliminated earlier within this round; assign order later after loop or use rank tie-break
            p.eliminatedOrder = room.round * 100 - rank;
          }
        }

        const isWin = rank <= winCutoff;
        if (isWin) {
          p.winStreak++;
          p.lossStreak = 0;
        } else {
          p.lossStreak++;
          p.winStreak = 0;
        }
        const streakCount = isWin ? p.winStreak : p.lossStreak;
        if (isWin) p.maxWinStreakReached = Math.max(p.maxWinStreakReached, p.winStreak);
        const streakBonus = this.streakBonus(streakCount, isWin);
        const interestPts = p.lockedInterestPoints;
        p.lockedInterestPoints = 0;

        const award: 'mvp' | 'svp' | undefined =
          p.id === mvpPlayerId ? 'mvp' : p.id === svpPlayerId ? 'svp' : undefined;
        const awardPts =
          award === 'mvp'
            ? (this.trial?.mvpPoints ?? GAME_CONSTANTS.MVP_BONUS_POINTS)
            : award === 'svp'
              ? GAME_CONSTANTS.SVP_BONUS_POINTS
              : 0;
        const roundScore = computeRoundScore(st.kills, st.assists, st.capturePoints);

        const ffaBasePts = getPacePreset(room.config.pace).baseRoundPoints;
        const totalGained =
          ffaBasePts +
          interestPts +
          streakBonus +
          st.capturePoints +
          st.kills +
          awardPts;
        p.totalPointsEarned += totalGained;
        p.killsTotal += st.kills;
        p.assistsTotal += st.assists;
        p.capturesTotal += st.captures;
        p.damageTotal += st.damageDealt;
        if (rank === 1) p.roundWinsTotal++;
        p.wallsBrokenTotal += st.wallsBroken;
        p.multiBounceKillsTotal += st.multiBounceKills;
        p.tripleRicochetKillsTotal += st.tripleRicochetKills;
        if (st.selfKilled) p.selfSuicidesTotal++;
        p.lowHpClutchTotal += st.lowHpClutchKills;
        if (st.decisiveClutch10Pct) p.decisiveClutch10PctAchieved = true;
        p.maxSingleRoundKills = Math.max(p.maxSingleRoundKills, st.kills);
        p.zoneControlSecTotal += st.zoneControlSec;
        p.hazardImpactTotal += st.hazardImpact;
        if (rank === 2) p.runnerUpRoundsTotal++;
        p.respecCoupons += st.chests;

        const highlights: string[] = [];
        if (st.bastionTriggered && rank === 1) highlights.push('不屈逆转');
        else if (st.bastionTriggered) highlights.push('触发不屈');
        if (st.wallsBroken >= 2) highlights.push(`拆墙×${st.wallsBroken}`);
        if (st.captures >= 2) highlights.push('打卡狂魔');
        if (st.selfKilled) {
          highlights.push(st.deathCause === 'self_splash' ? '高爆自伤' : '弹射乌龙');
        }

        placements.push({
          rank,
          id: p.id,
          name: p.name,
          color: p.color,
          isTeam: false,
          previousHp,
          hpLost,
          remainingHp: p.commanderHp,
          eliminatedNow,
          pointsBase: ffaBasePts,
          pointsInterest: interestPts,
          pointsStreak: streakBonus,
          pointsCapture: st.capturePoints,
          pointsKill: st.kills,
          pointsAward: awardPts,
          pointsTotalGained: totalGained,
          killsThisRound: st.kills,
          assistsThisRound: st.assists,
          capturesThisRound: st.captures,
          chestsThisRound: st.chests,
          damageDealt: st.damageDealt,
          damageTakenHp: st.damageTakenHp,
          damageBlockedShield: st.damageBlockedShield,
          damageTakenByCause: st.damageTakenByCause,
          wallsBroken: st.wallsBroken,
          roundScore,
          award,
          streakKind: isWin ? 'win' : 'loss',
          streakCount,
          deathCause: st.deathCause,
          highlights,
          revealedBuilds: eliminatedNow
            ? [
                {
                  playerId: p.id,
                  playerName: p.name,
                  color: p.color,
                  build: this.buildRevealed(p),
                },
              ]
            : undefined,
        });
      });
    }

    // Tag top damage dealer of the round
    const maxDmg = Math.max(0, ...placements.map((p) => p.damageDealt));
    if (maxDmg >= 80) {
      const dmgLeader = placements.find((p) => p.damageDealt === maxDmg);
      if (dmgLeader) dmgLeader.highlights.unshift('伤害王');
    }

    // Persist strictly-private per-player combat attribution & rolling 3-round public clues
    for (const p of room.players) {
      p.lastRoundAttribution = res.perPlayerAttributions[p.id];
    }
    const minClueRound = Math.max(1, room.round - 2);
    room.recentPublicClues = [
      ...room.recentPublicClues.filter((c) => c.round >= minClueRound && c.round !== room.round),
      ...res.publicClues,
    ];

    const winner = placements[0];
    room.lastRoundSummary = {
      round: room.round,
      mazeName: sim.maze.name,
      mazeTerrainLabel: sim.maze.terrainLabel,
      arenaRuleId: sim.arenaRuleId,
      durationSec: res.durationSec,
      winnerName: winner?.name ?? '平局',
      winnerColor: winner?.color ?? '#E11D48',
      mvp: mvpInfo,
      svp: svpInfo,
      highlight: res.highlight,
      placements,
    };
    room.roundHistory.push(room.lastRoundSummary);

    // Check if match is over
    let matchOver = false;
    if (room.config.mode === 'team') {
      const aliveTeams = room.teams.filter((t) => t.aliveInMatch);
      if (aliveTeams.length <= 1) {
        matchOver = true;
        const champTeam = aliveTeams[0] ?? room.teams.find((t) => `team_${t.teamId}` === winner?.id);
        if (champTeam) {
          room.champion = {
            isTeam: true,
            id: `team_${champTeam.teamId}`,
            name: champTeam.name,
            color: champTeam.color,
          };
        }
      }
    } else {
      const alivePlayers = room.players.filter((p) => p.aliveInMatch);
      if (alivePlayers.length <= 1) {
        matchOver = true;
        const champ = alivePlayers[0] ?? room.players.find((p) => p.id === winner?.id);
        if (champ) {
          room.champion = {
            isTeam: false,
            id: champ.id,
            name: champ.name,
            color: champ.color,
          };
        }
      }
    }

    if (matchOver && room.config.mode === 'ffa') {
      const sortedFfa = [...room.players].sort((a, b) => {
        const aChamp = room.champion?.id === a.id ? 1 : 0;
        const bChamp = room.champion?.id === b.id ? 1 : 0;
        if (aChamp !== bChamp) return bChamp - aChamp;
        if (a.aliveInMatch !== b.aliveInMatch) return a.aliveInMatch ? -1 : 1;
        if (a.commanderHp !== b.commanderHp) return b.commanderHp - a.commanderHp;
        const aOrd = a.eliminatedOrder ?? 999999;
        const bOrd = b.eliminatedOrder ?? 999999;
        if (aOrd !== bOrd) return bOrd - aOrd;
        return b.killsTotal - a.killsTotal || b.damageTotal - a.damageTotal;
      });
      sortedFfa.forEach((p, idx) => {
        p.finalRank = idx + 1;
      });
    }

    room.phaseGeneration++;
    const gen = room.phaseGeneration;
    room.sim = null;
    room.phase = 'round_end';
    room.pendingMatchOver = matchOver;
    if (!matchOver) {
      this.prepareNextArena(room, room.round + 1);
    } else {
      room.nextArena = undefined;
    }
    for (const p of room.players) {
      p.skipSummaryReady = p.isBot || !p.connected;
      p.offeredModules = undefined;
      p.selectedModule = null;
      p.isUnderdogOffer = false;
    }
    const summaryMs = getPacePreset(room.config.pace).roundEndSec * 1000;
    room.phaseEndsAt = Date.now() + summaryMs;
    this.broadcastRoomState(room);

    room.phaseTimer = setTimeout(() => {
      if (
        this.rooms.get(room.code) !== room ||
        room.phase !== 'round_end' ||
        room.phaseGeneration !== gen
      ) {
        return;
      }
      this.advanceFromRoundEnd(room);
    }, summaryMs);
  }

  setSkipSummary(socketId: string, round?: number): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.phase !== 'round_end') return;
    if (round !== undefined && round !== room.round) return;
    player.skipSummaryReady = true;
    this.broadcastRoomState(room);
    this.checkAllHumansSkipSummary(room);
  }

  private checkAllHumansSkipSummary(room: Room): void {
    if (room.phase !== 'round_end') return;
    const aliveConnectedHumans = room.players.filter(
      (p) => !p.isBot && p.connected && p.aliveInMatch,
    );
    if (aliveConnectedHumans.length > 0) {
      if (aliveConnectedHumans.every((p) => p.skipSummaryReady)) {
        this.advanceFromRoundEnd(room);
      }
      return;
    }
    // No alive humans left: any connected spectator human clicking skip advances immediately
    const anySpectatorSkipped = room.players.some(
      (p) => !p.isBot && p.connected && p.skipSummaryReady,
    );
    if (anySpectatorSkipped) {
      this.advanceFromRoundEnd(room);
    }
  }

  fastForwardBots(socketId: string): void {
    const ctx = this.getContext(socketId);
    if (!ctx) return;
    const { room } = ctx;
    if (room.phase === 'lobby' || room.phase === 'match_end') return;
    const aliveHumans = room.players.filter((p) => !p.isBot && p.aliveInMatch && p.connected);
    if (aliveHumans.length > 0) {
      this.broadcaster.sendError(socketId, '仍有存活玩家在场，无法快进比赛');
      return;
    }

    // Synchronously resolve remaining bot-only rounds up to match_end (safety cap 25 rounds)
    if (room.phaseTimer) clearTimeout(room.phaseTimer);
    this.clearEarlyAdvanceTimer(room);
    if (room.simInterval) clearInterval(room.simInterval);
    room.phaseTimer = null;
    room.simInterval = null;

    let guard = 0;
    const tickRate = 30;
    const dt = 1 / tickRate;
    const getPhase = (): RoomPhase => room.phase;
    while (getPhase() !== 'match_end' && guard < 25) {
      guard++;
      if (getPhase() === 'launching') {
        this.enterPrepPhase(room);
      }
      if (getPhase() === 'round_end') {
        this.advanceFromRoundEnd(room);
        if (getPhase() === 'match_end') break;
      }
      if (getPhase() === 'prep') {
        this.enterBattlePhase(room);
      }
      if (getPhase() === 'battle' && room.sim) {
        if (room.simInterval) {
          clearInterval(room.simInterval);
          room.simInterval = null;
        }
        let ticks = 0;
        while (!room.sim.finished && ticks < tickRate * (GAME_CONSTANTS.MAX_BATTLE_SEC + 5)) {
          room.sim.step(dt);
          room.sim.flushVfx();
          ticks++;
        }
        this.finishBattle(room);
      }
    }

    if (getPhase() === 'round_end' && room.pendingMatchOver) {
      this.advanceFromRoundEnd(room);
    } else {
      this.broadcastRoomState(room);
    }
  }

  private advanceFromRoundEnd(room: Room): void {
    if (room.phase !== 'round_end') return;
    room.phaseGeneration++;
    if (room.phaseTimer) clearTimeout(room.phaseTimer);
    this.clearEarlyAdvanceTimer(room);
    room.phaseTimer = null;
    if (room.pendingMatchOver) {
      room.phase = 'match_end';
      room.phaseEndsAt = 0;
      room.nextArena = undefined;
      room.matchAwards = this.computeMatchAwards(room);
      this.recordSeriesResult(room);
      if (this.onMatchSettled) {
        const rewardEvents: MatchParticipantRewardEvent[] = room.players
          .filter((p) => !p.isBot)
          .map((p) => {
            const wonMatch = room.champion
              ? room.champion.isTeam
                ? p.teamId !== null && room.champion.id === `team_${p.teamId}`
                : room.champion.id === p.id
              : false;
            // Personal cosmetic milestones are independent of the three podium slots.
            const earned = new Set((room.matchAwards ?? []).filter(a => a.playerId === p.id).map(a => a.id));
            if (p.lowHpClutchTotal >= 1) earned.add('medical_miracle');
            if (p.multiBounceKillsTotal >= 1) earned.add('ricochet_phd');
            if (p.wallsBrokenTotal >= 3) earned.add('demolition_chief');
            if (p.zoneControlSecTotal >= 12) earned.add('zone_landlord');
            const awardIds = [...earned];
            return {
              matchId: room.matchId,
              roomCode: room.code,
              profileId: p.profileId,
              playerId: p.id,
              wonMatch,
              roundWins: p.roundWinsTotal,
              capturesTotal: p.capturesTotal,
              killsTotal: p.killsTotal,
              wallsBrokenTotal: p.wallsBrokenTotal,
              maxSingleRoundKills: p.maxSingleRoundKills,
              maxWinStreak: p.maxWinStreakReached,
              tripleRicochetKills: p.tripleRicochetKillsTotal,
              decisiveClutch10Pct: p.decisiveClutch10PctAchieved,
              awardIds,
            };
          });
        try {
          this.onMatchSettled(rewardEvents);
        } catch {
          // Never interrupt match_end broadcast on reward hook errors
        }
      }
      for (const p of room.players) {
        p.rematchReady = false;
      }
      this.armIdleTimer(room);
      this.broadcastRoomState(room);
    } else {
      this.enterPrepPhase(room);
    }
  }

  private computeMatchAwards(room: Room): MatchFunAward[] {
    const candidates: Array<{ priority: number; award: MatchFunAward }> = [];
    const displayColor = (p: InternalPlayer): string =>
      room.config.mode === 'team' && p.teamId !== null
        ? (TEAM_META[p.teamId]?.color ?? p.color)
        : p.color;

    const pickMax = (
      getter: (p: InternalPlayer) => number,
      minThreshold: number,
      filter?: (p: InternalPlayer) => boolean,
    ): { player: InternalPlayer; value: number } | null => {
      let best: InternalPlayer | null = null;
      let bestVal = minThreshold - 1e-6;
      for (const p of room.players) {
        if (filter && !filter(p)) continue;
        const v = getter(p);
        if (v >= minThreshold && v > bestVal) {
          bestVal = v;
          best = p;
        }
      }
      return best ? { player: best, value: bestVal } : null;
    };

    const miracle = pickMax((p) => p.lowHpClutchTotal, 1);
    if (miracle) {
      candidates.push({
        priority: 100,
        award: {
          id: 'medical_miracle',
          title: '医学奇迹',
          subtitle: '残血或不屈绝境完成反杀',
          playerId: miracle.player.id,
          playerName: miracle.player.name,
          color: displayColor(miracle.player),
          metricText: `绝境反杀 ${miracle.value} 次`,
        },
      });
    }

    const suicide = pickMax((p) => p.selfSuicidesTotal, 1);
    if (suicide) {
      candidates.push({
        priority: 95,
        award: {
          id: 'self_sabotage',
          title: '我杀我自己',
          subtitle: '反弹炮弹或高爆溅射乌龙出局',
          playerId: suicide.player.id,
          playerName: suicide.player.name,
          color: displayColor(suicide.player),
          metricText: `乌龙自毁 ${suicide.value} 次`,
        },
      });
    }

    const ricochet = pickMax((p) => p.multiBounceKillsTotal, 1);
    if (ricochet) {
      candidates.push({
        priority: 90,
        award: {
          id: 'ricochet_phd',
          title: '几何学博士',
          subtitle: '全场最多多次折射击杀',
          playerId: ricochet.player.id,
          playerName: ricochet.player.name,
          color: displayColor(ricochet.player),
          metricText: `多跳折射杀 ${ricochet.value} 次`,
        },
      });
    }

    const hazard = pickMax((p) => p.hazardImpactTotal, 2);
    if (hazard) {
      candidates.push({
        priority: 86,
        award: {
          id: 'hazard_mastermind',
          title: '真正的幕后黑手',
          subtitle: '借过载区或脆墙制造致命战果',
          playerId: hazard.player.id,
          playerName: hazard.player.name,
          color: displayColor(hazard.player),
          metricText: `机关战果 ${hazard.value} 次`,
        },
      });
    }

    const demo = pickMax((p) => p.wallsBrokenTotal, 3);
    if (demo) {
      candidates.push({
        priority: 82,
        award: {
          id: 'demolition_chief',
          title: '拆迁办主任',
          subtitle: '全场破坏墙体段数最多',
          playerId: demo.player.id,
          playerName: demo.player.name,
          color: displayColor(demo.player),
          metricText: `累计拆墙 ${demo.value} 段`,
        },
      });
    }

    const puncher = pickMax((p) => p.capturesTotal, 4);
    if (puncher) {
      candidates.push({
        priority: 78,
        award: {
          id: 'auto_puncher',
          title: '全自动打卡机',
          subtitle: '整场占领打卡点次数之最',
          playerId: puncher.player.id,
          playerName: puncher.player.name,
          color: displayColor(puncher.player),
          metricText: `累计打卡 ${puncher.value} 次`,
        },
      });
    }

    const alwaysSecond = pickMax(
      (p) => p.runnerUpRoundsTotal,
      3,
      (p) => {
        if (!room.champion) return true;
        return room.champion.isTeam
          ? `team_${p.teamId}` !== room.champion.id
          : p.id !== room.champion.id;
      },
    );
    if (alwaysSecond) {
      candidates.push({
        priority: 75,
        award: {
          id: 'always_second',
          title: '就差一点',
          subtitle: '多次斩获单轮第二却遗憾未夺冠',
          playerId: alwaysSecond.player.id,
          playerName: alwaysSecond.player.name,
          color: displayColor(alwaysSecond.player),
          metricText: `单轮亚军 ${alwaysSecond.value} 次`,
        },
      });
    }

    const landlord = pickMax((p) => p.zoneControlSecTotal, 12);
    if (landlord) {
      candidates.push({
        priority: 70,
        award: {
          id: 'zone_landlord',
          title: '迷宫房东',
          subtitle: '占区读条驻留时间全场最长',
          playerId: landlord.player.id,
          playerName: landlord.player.name,
          color: displayColor(landlord.player),
          metricText: `累计控区 ${Math.round(landlord.value)}s`,
        },
      });
    }

    candidates.sort((a, b) => b.priority - a.priority);
    const picked: MatchFunAward[] = [];
    const awardedPlayers = new Set<string>();
    // First pass: prefer distinct players so multiple participants get memorable awards
    for (const c of candidates) {
      if (picked.length >= 3) break;
      if (awardedPlayers.has(c.award.playerId)) continue;
      picked.push(c.award);
      awardedPlayers.add(c.award.playerId);
    }
    // Second pass: fill up to 3 if fewer than 3 distinct winners qualified
    for (const c of candidates) {
      if (picked.length >= 3) break;
      if (picked.some((a) => a.id === c.award.id)) continue;
      picked.push(c.award);
    }
    return picked;
  }

  private recordSeriesResult(room: Room): void {
    room.seriesMatchCount++;
    const awardsByPlayer = new Map<string, number>();
    for (const aw of room.matchAwards ?? []) {
      awardsByPlayer.set(aw.playerId, (awardsByPlayer.get(aw.playerId) ?? 0) + 1);
    }

    if (room.config.mode === 'team') {
      const activeTeamIds = new Set(
        room.players.map((p) => p.teamId).filter((id): id is number => id !== null),
      );
      for (const tid of activeTeamIds) {
        const team = room.teams.find((t) => t.teamId === tid);
        if (!team) continue;
        const key = `team_${tid}`;
        const members = room.players.filter((p) => p.teamId === tid);
        const teamKills = members.reduce((s, m) => s + m.killsTotal, 0);
        const teamAwards = members.reduce((s, m) => s + (awardsByPlayer.get(m.id) ?? 0), 0);
        const isWin = room.champion?.isTeam && room.champion.id === key ? 1 : 0;
        const prev = room.seriesRecords.get(key);
        room.seriesRecords.set(key, {
          key,
          name: team.name,
          color: team.color,
          isTeam: true,
          wins: (prev?.wins ?? 0) + isWin,
          matches: (prev?.matches ?? 0) + 1,
          totalKills: (prev?.totalKills ?? 0) + teamKills,
          awardsCount: (prev?.awardsCount ?? 0) + teamAwards,
        });
      }
    } else {
      for (const p of room.players) {
        const key = p.id;
        const isWin = !room.champion?.isTeam && room.champion?.id === p.id ? 1 : 0;
        const prev = room.seriesRecords.get(key);
        room.seriesRecords.set(key, {
          key,
          name: p.name,
          color: p.color,
          isTeam: false,
          wins: (prev?.wins ?? 0) + isWin,
          matches: (prev?.matches ?? 0) + 1,
          totalKills: (prev?.totalKills ?? 0) + p.killsTotal,
          awardsCount: (prev?.awardsCount ?? 0) + (awardsByPlayer.get(p.id) ?? 0),
        });
      }
    }
  }

  private buildSeriesState(room: Room): SessionSeriesState | undefined {
    if (room.seriesMatchCount <= 0) return undefined;
    const leaderboard = Array.from(room.seriesRecords.values()).sort(
      (a, b) =>
        b.wins - a.wins ||
        b.totalKills - a.totalKills ||
        b.awardsCount - a.awardsCount ||
        a.name.localeCompare(b.name),
    );
    return {
      winnerKey: room.config.seriesLength && leaderboard[0]?.wins >= Math.ceil(room.config.seriesLength / 2)
        ? leaderboard[0].key : undefined,
      matchCount: room.seriesMatchCount,
      leaderboard,
    };
  }

  private buildPayloadFor(room: Room, viewer: InternalPlayer): RoomStatePayload {
    const players: PlayerPublicState[] = room.players.map((p) => {
      // Secrecy rule: ONLY reveal build if viewer === p, OR p is eliminated, OR match ended!
      const shouldReveal =
        p.id === viewer.id || !p.aliveInMatch || room.phase === 'match_end';
      return {
        id: p.id,
        name: p.name,
        isBot: p.isBot,
        botPersona: undefined,
        isHost: p.isHost,
        connected: p.connected,
        color:
          room.config.mode === 'team' && p.teamId !== null
            ? (TEAM_META[p.teamId]?.color ?? p.color)
            : p.color,
        teamId: p.teamId,
        commanderHp: p.commanderHp,
        aliveInMatch: p.aliveInMatch,
        ready: p.ready,
        rosterReady: p.rosterReady,
        posterId: p.posterId,
        boardId: p.boardId,
        skipSummaryReady: p.skipSummaryReady,
        rematchReady: p.rematchReady,
        respecCoupons:
          p.id === viewer.id || room.phase === 'match_end' ? p.respecCoupons : 0,
        totalPointsEarned: p.totalPointsEarned,
        killsTotal: p.killsTotal,
        assistsTotal: p.assistsTotal,
        capturesTotal: p.capturesTotal,
        damageTotal: p.damageTotal,
        winStreak: p.winStreak,
        lossStreak: p.lossStreak,
        eliminatedRound: p.eliminatedRound,
        finalRank: p.finalRank,
        revealedBuild: shouldReveal ? this.buildRevealed(p) : undefined,
      };
    });

    const teams: TeamPublicState[] = room.teams.map((t) => ({
      teamId: t.teamId,
      name: t.name,
      color: t.color,
      commanderHp: t.commanderHp,
      aliveInMatch: t.aliveInMatch,
    }));

    const availablePoints = Math.max(0, viewer.totalPointsEarned - computeBuildPointCost(viewer.attributes));

    // F3: During round_end, report the EXACT settled interest earned by viewer in the just-finished round
    // (from placement or team memberBreakdowns), or `null` if viewer did not participate — NEVER post-payout balance!
    let settledInterestPoints: number | null | undefined;
    if (room.phase === 'round_end' && room.lastRoundSummary) {
      let found: number | null = null;
      for (const pl of room.lastRoundSummary.placements) {
        if (pl.memberBreakdowns && pl.memberBreakdowns.length > 0) {
          const mb = pl.memberBreakdowns.find((m) => m.playerId === viewer.id);
          if (mb) {
            found = mb.pointsInterest;
            break;
          }
        } else if (pl.id === viewer.id) {
          found = pl.pointsInterest;
          break;
        }
      }
      settledInterestPoints = found;
    }

    const selfPrivate: PlayerPrivateState = {
      attributes: { ...viewer.attributes },
      lockedAttributes: { ...viewer.lockedAttributes },
      strategy: { ...viewer.strategy },
      availablePoints,
      lockedInterestPoints:
        room.phase === 'battle'
          ? viewer.lockedInterestPoints
          : room.phase === 'round_end'
            ? (settledInterestPoints ?? 0)
            : computeInterestPoints(availablePoints),
      ...(room.phase === 'round_end' ? { settledInterestPoints: settledInterestPoints ?? null } : {}),
      winStreak: viewer.winStreak,
      lossStreak: viewer.lossStreak,
      respecCoupons: viewer.respecCoupons,
      archetypeTitle: generate2KArchetype(viewer.attributes),
      badges: getUnlockedBadges(viewer.attributes),
      reconnectToken: viewer.reconnectToken,
      buildVersion: viewer.buildVersion,
      lastAckOpId: viewer.lastAckOpId,
      ...(viewer.offeredModules && viewer.offeredModules.length > 0
        ? {
            offeredModules: [...viewer.offeredModules],
            selectedModule: viewer.selectedModule ?? null,
            isUnderdogOffer: Boolean(viewer.isUnderdogOffer),
          }
        : {}),
      commanderOrder: cloneCommanderOrderConfig(viewer.commanderOrder),
    };

    const series = this.buildSeriesState(room);

    return {
      roomCode: room.code,
      matchId: room.matchId,
      phase: room.phase,
      lobbyStep: room.lobbyStep,
      ...(room.prepFastStartLocked ? { prepFastStartLocked: true } : {}),
      round: room.round,
      phaseEndsAt: room.phaseEndsAt,
      config: { ...room.config },
      players,
      teams,
      selfId: viewer.id,
      selfPrivate,
      selfRoundAttribution: viewer.lastRoundAttribution,
      publicClues: room.recentPublicClues,
      pendingDraftStrategy: viewer.draftStrategy,
      currentMazeId: room.currentMazeId,
      nextArena: room.nextArena,
      ...(room.roundSpawns.length > 0 ? { roundSpawns: room.roundSpawns } : {}),
      ...(room.activeBounty ? { activeBounty: room.activeBounty } : {}),
      ...(room.phase === 'prep' && room.round === 1 && this.hasMutator(room, 'mirror_opening')
        ? { mirrorOpeningLocked: true }
        : {}),
      lastRoundSummary: room.lastRoundSummary,
      ...(room.roundHistory.length > 0 ? { roundHistory: room.roundHistory } : {}),
      champion: room.champion,
      ...(room.matchAwards && room.matchAwards.length > 0 ? { matchAwards: room.matchAwards } : {}),
      ...(series ? { series } : {}),
    };
  }

  private sendRoomStateToPlayer(room: Room, player: InternalPlayer): void {
    if (!player.socketId || !player.connected) return;
    this.broadcaster.sendRoomState(player.socketId, this.buildPayloadFor(room, player));
  }

  private broadcastRoomState(room: Room): void {
    for (const p of room.players) {
      this.sendRoomStateToPlayer(room, p);
    }
  }
}

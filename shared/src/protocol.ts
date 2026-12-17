import type {
  AiPersonaId,
  Attributes,
  BattleHornEvent,
  BattlePrivateState,
  BattleSnapshot,
  BrainStrategy,
  CommanderOrderId,
  GameMode,
  GamePace,
  LobbyStep,
  PartyMutatorId,
  RoomConfig,
  RoomPresetId,
  RoomStatePayload,
  TacticalModuleId,
} from './types.js';

export const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 4;
export const WS_MAX_MESSAGE_BYTES = 8192;
export const WS_MAX_MESSAGES_PER_SEC = 30;
export const IDLE_ROOM_TIMEOUT_MS = 15 * 60 * 1000;

export const WS_CLOSE_CODES = {
  NORMAL: 1000,
  ROOM_NOT_FOUND: 4004,
  IDLE_TIMEOUT: 4008,
  SESSION_REPLACED: 4009,
  RATE_LIMITED: 4029,
  INVALID_ROOM_CODE: 4400,
} as const;

export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function isValidRoomCode(raw: string): boolean {
  return /^[A-Z0-9]{4,6}$/.test(normalizeRoomCode(raw));
}

export type ClientMessage =
  | { type: 'room:create'; name: string; posterId?: string; boardId?: string }
  | {
      type: 'room:quickSolo';
      name: string;
      botCount?: number;
      mode?: GameMode;
      pace?: GamePace;
      preset?: RoomPresetId;
      mutators?: PartyMutatorId[];
      posterId?: string;
      boardId?: string;
      autoStart?: boolean;
    }
  | {
      type: 'room:join';
      roomCode: string;
      name: string;
      reconnectPlayerId?: string;
      reconnectToken?: string;
      posterId?: string;
      boardId?: string;
    }
  | { type: 'room:leave' }
  | { type: 'room:updateConfig'; partial: Partial<RoomConfig> }
  | { type: 'room:setLobbyStep'; step: LobbyStep }
  | { type: 'room:setRosterReady'; ready: boolean }
  | { type: 'room:balanceTeams' }
  | { type: 'room:setCosmetics'; posterId?: string; boardId?: string }
  | { type: 'room:addBot'; personaId?: AiPersonaId }
  | { type: 'room:removeBot'; botId: string }
  | { type: 'room:setTeam'; targetId: string; teamId: number }
  | { type: 'room:start' }
  | { type: 'room:returnLobby' }
  | { type: 'room:voteRematch'; ready: boolean }
  | { type: 'room:resetSeries' }
  | {
      type: 'prep:updateBuild';
      attributes: Attributes;
      strategy: BrainStrategy;
      round?: number;
      opId?: string;
    }
  | { type: 'prep:useRespec'; round?: number; opId?: string }
  | {
      type: 'prep:commitRespec';
      attributes: Attributes;
      strategy: BrainStrategy;
      round?: number;
      opId?: string;
    }
  | { type: 'prep:setReady'; ready: boolean; round?: number; buildVersion?: number }
  | { type: 'prep:selectModule'; moduleId: TacticalModuleId | null; round?: number }
  | { type: 'prep:setCommanderOrder'; orderId: CommanderOrderId; autoTrigger: boolean; round?: number }
  | { type: 'battle:draftStrategy'; strategy: BrainStrategy }
  | { type: 'battle:triggerOrder' }
  | { type: 'battle:honk'; doubleTap?: boolean }
  | { type: 'round:skipSummary'; round?: number }
  | { type: 'room:fastForwardBots' }
  | { type: 'ping'; ts?: number };

export type ServerMessage =
  | { type: 'room:state'; payload: RoomStatePayload }
  | { type: 'battle:snapshot'; snapshot: BattleSnapshot }
  | { type: 'battle:private'; state: BattlePrivateState }
  | { type: 'battle:horn'; event: BattleHornEvent }
  | { type: 'room:error'; message: string }
  | { type: 'pong'; ts?: number };

export interface CreateRoomApiResponse {
  ok: boolean;
  roomCode?: string;
  message?: string;
}

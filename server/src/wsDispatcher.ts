import {
  type ClientMessage,
  normalizeRoomCode,
  type ServerMessage,
  WS_CLOSE_CODES,
  WS_MAX_MESSAGE_BYTES,
  WS_MAX_MESSAGES_PER_SEC,
} from '@tank-war/shared';
import type { RoomManager } from './roomManager.js';

export interface WsTransportHooks {
  send(socketId: string, message: ServerMessage): void;
  close(socketId: string, code?: number, reason?: string): void;
}

export class SocketRateTracker {
  private readonly buckets = new Map<string, number[]>();

  allow(socketId: string, now = Date.now()): boolean {
    const cutoff = now - 1000;
    let stamps = this.buckets.get(socketId);
    if (!stamps) {
      stamps = [];
      this.buckets.set(socketId, stamps);
    }
    while (stamps.length > 0 && stamps[0] <= cutoff) {
      stamps.shift();
    }
    if (stamps.length >= WS_MAX_MESSAGES_PER_SEC) {
      return false;
    }
    stamps.push(now);
    return true;
  }

  delete(socketId: string): void {
    this.buckets.delete(socketId);
  }
}

const utf8Encoder = new TextEncoder();

export function handleRawWsMessage(
  roomManager: RoomManager,
  transport: WsTransportHooks,
  rateTracker: SocketRateTracker,
  socketId: string,
  rawText: string,
  routeRoomCode?: string,
  profileId?: string,
): void {
  if (utf8Encoder.encode(rawText).byteLength > WS_MAX_MESSAGE_BYTES) {
    transport.send(socketId, { type: 'room:error', message: '消息过大，已拒绝处理' });
    return;
  }

  if (!rateTracker.allow(socketId)) {
    transport.send(socketId, { type: 'room:error', message: '操作过于频繁，请稍后再试' });
    return;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return;
  }

  if (!parsed || typeof parsed !== 'object' || typeof (parsed as { type?: unknown }).type !== 'string') {
    return;
  }

  const msg = parsed as ClientMessage;

  switch (msg.type) {
    case 'ping': {
      transport.send(socketId, { type: 'pong', ts: typeof msg.ts === 'number' ? msg.ts : Date.now() });
      return;
    }
    case 'room:create': {
      const name = typeof msg.name === 'string' && msg.name.trim() ? msg.name : '指挥官';
      const created = roomManager.createRoom(socketId, name, routeRoomCode, {
        posterId: typeof msg.posterId === 'string' ? msg.posterId : undefined,
        boardId: typeof msg.boardId === 'string' ? msg.boardId : undefined,
        profileId,
      });
      if (!created) {
        transport.close(socketId, WS_CLOSE_CODES.NORMAL, 'Create failed');
      }
      return;
    }
    case 'room:quickSolo': {
      const name = typeof msg.name === 'string' && msg.name.trim() ? msg.name : '指挥官';
      const botCount =
        typeof msg.botCount === 'number' && Number.isInteger(msg.botCount) ? msg.botCount : 3;
      const mode = msg.mode === 'team' ? 'team' : 'ffa';
      const pace = msg.pace === 'turbo' ? 'turbo' : 'classic';
      const preset =
        msg.preset === 'classic' || msg.preset === 'turbo' || msg.preset === 'party'
          ? msg.preset
          : undefined;
      const mutators = Array.isArray(msg.mutators) ? msg.mutators : undefined;
      const created = roomManager.createQuickSoloRoom(
        socketId,
        name,
        botCount,
        mode,
        routeRoomCode,
        pace,
        preset,
        mutators,
        {
          posterId: typeof msg.posterId === 'string' ? msg.posterId : undefined,
          boardId: typeof msg.boardId === 'string' ? msg.boardId : undefined,
          profileId,
          autoStart: Boolean(msg.autoStart),
        },
      );
      if (!created) {
        transport.close(socketId, WS_CLOSE_CODES.NORMAL, 'Create failed');
      }
      return;
    }
    case 'room:join': {
      const targetCode = normalizeRoomCode(
        typeof msg.roomCode === 'string' && msg.roomCode.trim()
          ? msg.roomCode
          : (routeRoomCode ?? ''),
      );
      const name = typeof msg.name === 'string' && msg.name.trim() ? msg.name : '指挥官';
      const reconnectId = typeof msg.reconnectPlayerId === 'string' ? msg.reconnectPlayerId : undefined;
      const reconnectToken =
        typeof msg.reconnectToken === 'string' ? msg.reconnectToken : undefined;
      const joined = roomManager.joinRoom(targetCode, socketId, name, reconnectId, reconnectToken, {
        posterId: typeof msg.posterId === 'string' ? msg.posterId : undefined,
        boardId: typeof msg.boardId === 'string' ? msg.boardId : undefined,
        profileId,
      });
      if (!joined) {
        const roomExists = roomManager.hasRoom(targetCode);
        transport.close(
          socketId,
          roomExists ? WS_CLOSE_CODES.NORMAL : WS_CLOSE_CODES.ROOM_NOT_FOUND,
          roomExists ? 'Join rejected' : 'Room not found',
        );
      }
      return;
    }
    case 'room:leave': {
      roomManager.detachSocket(socketId, true);
      return;
    }
    case 'room:updateConfig': {
      if (msg.partial && typeof msg.partial === 'object') {
        roomManager.updateConfig(socketId, msg.partial);
      }
      return;
    }
    case 'room:setLobbyStep': {
      if (msg.step === 'settings' || msg.step === 'roster') {
        roomManager.setLobbyStep(socketId, msg.step);
      }
      return;
    }
    case 'room:setRosterReady': {
      roomManager.setRosterReady(socketId, Boolean(msg.ready));
      return;
    }
    case 'room:balanceTeams': {
      roomManager.balanceTeams(socketId);
      return;
    }
    case 'room:setCosmetics': {
      roomManager.setPlayerCosmetics(
        socketId,
        typeof msg.posterId === 'string' ? msg.posterId : undefined,
        typeof msg.boardId === 'string' ? msg.boardId : undefined,
      );
      return;
    }
    case 'room:addBot': {
      roomManager.addBot(socketId, msg.personaId);
      return;
    }
    case 'room:removeBot': {
      if (typeof msg.botId === 'string') {
        roomManager.removeBot(socketId, msg.botId);
      }
      return;
    }
    case 'room:setTeam': {
      if (typeof msg.targetId === 'string' && typeof msg.teamId === 'number' && Number.isInteger(msg.teamId)) {
        roomManager.setPlayerTeam(socketId, msg.targetId, msg.teamId);
      } else {
        transport.send(socketId, { type: 'room:error', message: '队伍参数无效' });
      }
      return;
    }
    case 'room:start': {
      roomManager.startMatch(socketId);
      return;
    }
    case 'room:returnLobby': {
      roomManager.returnToLobby(socketId);
      return;
    }
    case 'room:voteRematch': {
      roomManager.voteRematch(socketId, Boolean(msg.ready));
      return;
    }
    case 'room:resetSeries': {
      roomManager.resetSeries(socketId);
      return;
    }
    case 'prep:updateBuild': {
      const round = typeof msg.round === 'number' && Number.isInteger(msg.round) ? msg.round : undefined;
      const opId = typeof msg.opId === 'string' && msg.opId.length <= 64 ? msg.opId : undefined;
      if (msg.attributes && typeof msg.attributes === 'object' && msg.strategy && typeof msg.strategy === 'object') {
        roomManager.updateBuild(socketId, msg.attributes, msg.strategy, round, opId);
      } else {
        transport.send(socketId, { type: 'room:error', message: '构筑数据格式无效' });
      }
      return;
    }
    case 'prep:useRespec': {
      const round = typeof msg.round === 'number' && Number.isInteger(msg.round) ? msg.round : undefined;
      const opId = typeof msg.opId === 'string' && msg.opId.length <= 64 ? msg.opId : undefined;
      roomManager.useRespecCoupon(socketId, round, opId);
      return;
    }
    case 'prep:commitRespec': {
      const round = typeof msg.round === 'number' && Number.isInteger(msg.round) ? msg.round : undefined;
      const opId = typeof msg.opId === 'string' && msg.opId.length <= 64 ? msg.opId : undefined;
      if (msg.attributes && typeof msg.attributes === 'object' && msg.strategy && typeof msg.strategy === 'object') {
        roomManager.commitRespecDraft(socketId, msg.attributes, msg.strategy, round, opId);
      } else {
        transport.send(socketId, { type: 'room:error', message: '洗点草稿数据格式无效' });
      }
      return;
    }
    case 'prep:setReady': {
      if (typeof msg.ready !== 'boolean') {
        transport.send(socketId, { type: 'room:error', message: '准备状态参数无效' });
        return;
      }
      const round = typeof msg.round === 'number' && Number.isInteger(msg.round) ? msg.round : undefined;
      const buildVersion =
        typeof msg.buildVersion === 'number' && Number.isInteger(msg.buildVersion)
          ? msg.buildVersion
          : undefined;
      roomManager.setReady(socketId, msg.ready, round, buildVersion);
      return;
    }
    case 'prep:selectModule': {
      const round = typeof msg.round === 'number' && Number.isInteger(msg.round) ? msg.round : undefined;
      const moduleId = msg.moduleId === null ? null : typeof msg.moduleId === 'string' ? msg.moduleId : undefined;
      if (moduleId === undefined) {
        transport.send(socketId, { type: 'room:error', message: '战术模块参数无效' });
        return;
      }
      roomManager.selectTacticalModule(socketId, moduleId, round);
      return;
    }
    case 'prep:setCommanderOrder': {
      const round = typeof msg.round === 'number' && Number.isInteger(msg.round) ? msg.round : undefined;
      if (typeof msg.orderId !== 'string' || typeof msg.autoTrigger !== 'boolean') {
        transport.send(socketId, { type: 'room:error', message: '指挥官底牌参数无效' });
        return;
      }
      roomManager.setCommanderOrder(socketId, msg.orderId, msg.autoTrigger, round);
      return;
    }
    case 'battle:draftStrategy': {
      if (msg.strategy && typeof msg.strategy === 'object') {
        roomManager.setBattleDraftStrategy(socketId, msg.strategy);
      }
      return;
    }
    case 'battle:triggerOrder': {
      roomManager.triggerCommanderOrder(socketId);
      return;
    }
    case 'battle:honk': {
      roomManager.triggerBattleHorn(socketId, Boolean(msg.doubleTap));
      return;
    }
    case 'round:skipSummary': {
      const round = typeof msg.round === 'number' && Number.isInteger(msg.round) ? msg.round : undefined;
      roomManager.setSkipSummary(socketId, round);
      return;
    }
    case 'room:fastForwardBots': {
      roomManager.fastForwardBots(socketId);
      return;
    }
    default:
      return;
  }
}

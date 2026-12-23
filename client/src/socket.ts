import {
  type BattleHornEvent,
  type BattlePrivateState,
  type BattleSnapshot,
  type ClientMessage,
  type CreateRoomApiResponse,
  type GameMode,
  type GamePace,
  isValidRoomCode,
  normalizeRoomCode,
  type RoomPresetId,
  type RoomStatePayload,
  type ServerMessage,
  WS_CLOSE_CODES,
} from '@tank-war/shared';

import { highlightBuffer } from './game/arena/highlightBuffer';

export type ConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected';
export type BattleSnapshotListener = (snapshot: BattleSnapshot, receivedAt: number) => void;
export type BattlePrivateListener = (state: BattlePrivateState) => void;
export type BattleHornListener = (event: BattleHornEvent) => void;

export interface TankClientListeners {
  onRoomState?: (payload: RoomStatePayload) => void;
  onBattleSnapshot?: (snapshot: BattleSnapshot) => void;
  onError?: (message: string) => void;
  onStatusChange?: (status: ConnectionStatus) => void;
  onSessionExpired?: () => void;
}

const RECONNECT_DELAYS_MS = [800, 1500, 2500, 4000, 6000];
const HEARTBEAT_INTERVAL_MS = 15_000;
const LIVENESS_TIMEOUT_MS = 35_000;
const HANDSHAKE_TIMEOUT_MS = 10_000;

function getHttpBaseUrl(): string {
  const configured = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (configured && configured.trim()) {
    return configured.trim().replace(/\/+$/, '');
  }
  return window.location.origin;
}

function toWsUrl(httpBase: string, path: string): string {
  const wsBase = httpBase.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
  return `${wsBase}${path}`;
}

export class TankClient {
  private ws: WebSocket | null = null;
  private listeners: TankClientListeners = {};
  private battleListeners = new Set<BattleSnapshotListener>();
  private battlePrivateListeners = new Set<BattlePrivateListener>();
  private battleHornListeners = new Set<BattleHornListener>();
  private latestBattlePrivate: BattlePrivateState | null = null;
  private pendingSnapshots: Array<{ snapshot: BattleSnapshot; receivedAt: number }> = [];
  private status: ConnectionStatus = 'idle';
  private actionToken = 0;
  private connToken = 0;
  private manualClose = false;
  private reconnectAttempt = 0;
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private handshakeTimer: number | null = null;
  private lastServerActivityAt = 0;
  private visibilityListenerBound = false;
  private session: {
    roomCode: string;
    name: string;
    playerId?: string;
    reconnectToken?: string;
  } | null = null;

  constructor() {
    if (typeof document !== 'undefined' && !this.visibilityListenerBound) {
      this.visibilityListenerBound = true;
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && this.ws?.readyState === WebSocket.OPEN) {
          // Reset liveness clock after tab suspension and send an immediate ping
          this.lastServerActivityAt = Date.now();
          this.send({ type: 'ping', ts: Date.now() });
        }
      });
    }
  }

  setListeners(listeners: TankClientListeners): void {
    this.listeners = listeners;
  }

  subscribeBattleSnapshot(listener: BattleSnapshotListener): () => void {
    this.battleListeners.add(listener);
    if (this.pendingSnapshots.length > 0) {
      const queued = this.pendingSnapshots;
      this.pendingSnapshots = [];
      for (const item of queued) {
        listener(item.snapshot, item.receivedAt);
      }
    }
    return () => {
      this.battleListeners.delete(listener);
    };
  }

  subscribeBattlePrivate(listener: BattlePrivateListener): () => void {
    this.battlePrivateListeners.add(listener);
    if (this.latestBattlePrivate) {
      listener(this.latestBattlePrivate);
    }
    return () => {
      this.battlePrivateListeners.delete(listener);
    };
  }

  subscribeBattleHorn(listener: BattleHornListener): () => void {
    this.battleHornListeners.add(listener);
    return () => {
      this.battleHornListeners.delete(listener);
    };
  }

  private setStatus(next: ConnectionStatus): void {
    if (this.status === next) return;
    this.status = next;
    this.listeners.onStatusChange?.(next);
  }

  private clearTimers(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.handshakeTimer !== null) {
      window.clearTimeout(this.handshakeTimer);
      this.handshakeTimer = null;
    }
  }

  private closeCurrentSocket(sendLeave: boolean): void {
    this.clearTimers();
    const existing = this.ws;
    this.ws = null;
    if (!existing) return;
    if (sendLeave && existing.readyState === WebSocket.OPEN) {
      try {
        existing.send(JSON.stringify({ type: 'room:leave' } satisfies ClientMessage));
      } catch {
        // ignore
      }
    }
    try {
      existing.close(WS_CLOSE_CODES.NORMAL, sendLeave ? 'Client left' : 'Switching socket');
    } catch {
      // ignore
    }
  }

  private async allocateRoomCode(): Promise<string | null> {
    try {
      const res = await fetch(`${getHttpBaseUrl()}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!res.ok) {
        this.listeners.onError?.('创建房间失败，请稍后重试');
        return null;
      }
      const data = (await res.json()) as CreateRoomApiResponse;
      if (!data.ok || !data.roomCode) {
        this.listeners.onError?.(data.message || '创建房间失败，请稍后重试');
        return null;
      }
      return normalizeRoomCode(data.roomCode);
    } catch {
      this.listeners.onError?.('无法连接到游戏服务器，请检查网络');
      return null;
    }
  }

  async createRoom(name: string, cosmetics?: { posterId?: string; boardId?: string }): Promise<void> {
    const action = ++this.actionToken;
    this.manualClose = false;
    this.reconnectAttempt = 0;
    this.setStatus('connecting');
    const roomCode = await this.allocateRoomCode();
    if (action !== this.actionToken) return;
    if (!roomCode) {
      this.setStatus('idle');
      return;
    }
    this.session = { roomCode, name };
    this.openSocket(roomCode, {
      type: 'room:create',
      name,
      posterId: cosmetics?.posterId,
      boardId: cosmetics?.boardId,
    });
  }

  async quickSolo(
    name: string,
    botCount: number,
    mode: GameMode,
    pace: GamePace = 'classic',
    preset?: RoomPresetId,
    cosmetics?: { posterId?: string; boardId?: string },
  ): Promise<void> {
    const action = ++this.actionToken;
    this.manualClose = false;
    this.reconnectAttempt = 0;
    this.setStatus('connecting');
    const roomCode = await this.allocateRoomCode();
    if (action !== this.actionToken) return;
    if (!roomCode) {
      this.setStatus('idle');
      return;
    }
    this.session = { roomCode, name };
    this.openSocket(roomCode, {
      type: 'room:quickSolo',
      name,
      botCount,
      mode,
      pace,
      preset,
      posterId: cosmetics?.posterId,
      boardId: cosmetics?.boardId,
      autoStart: true,
    });
  }

  joinRoom(
    rawRoomCode: string,
    name: string,
    reconnectPlayerId?: string,
    reconnectToken?: string,
    cosmetics?: { posterId?: string; boardId?: string },
  ): void {
    const roomCode = normalizeRoomCode(rawRoomCode);
    if (!isValidRoomCode(roomCode)) {
      this.listeners.onError?.('请输入有效的 4~6 位房间号');
      return;
    }
    this.actionToken++;
    this.manualClose = false;
    this.reconnectAttempt = 0;
    this.session = { roomCode, name, playerId: reconnectPlayerId, reconnectToken };
    this.setStatus(reconnectPlayerId ? 'reconnecting' : 'connecting');
    this.openSocket(roomCode, {
      type: 'room:join',
      roomCode,
      name,
      reconnectPlayerId,
      reconnectToken,
      posterId: cosmetics?.posterId,
      boardId: cosmetics?.boardId,
    });
  }

  retryReconnect(): void {
    if (!this.session?.roomCode || !this.session.playerId || !this.session.reconnectToken) return;
    this.actionToken++;
    this.manualClose = false;
    this.reconnectAttempt = 0;
    this.setStatus('reconnecting');
    const { roomCode, name, playerId, reconnectToken } = this.session;
    this.openSocket(roomCode, {
      type: 'room:join',
      roomCode,
      name,
      reconnectPlayerId: playerId,
      reconnectToken,
    });
  }

  send(msg: ClientMessage): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }

  leave(): void {
    this.actionToken++;
    this.manualClose = true;
    this.connToken++;
    this.session = null;
    this.pendingSnapshots = [];
    this.reconnectAttempt = 0;
    this.closeCurrentSocket(true);
    this.setStatus('idle');
  }

  private openSocket(roomCode: string, initialMessage: ClientMessage): void {
    this.closeCurrentSocket(false);
    const token = ++this.connToken;
    const url = toWsUrl(getHttpBaseUrl(), `/ws/room/${encodeURIComponent(roomCode)}`);

    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      this.listeners.onError?.('无法建立实时联机连接');
      this.setStatus('idle');
      return;
    }

    this.ws = ws;
    let openedOnce = false;
    let handshakeConfirmed = false;
    let receivedRoomError = false;
    let localTimeoutClose = false;
    this.lastServerActivityAt = Date.now();

    ws.onopen = () => {
      if (token !== this.connToken) {
        ws.close();
        return;
      }
      openedOnce = true;
      this.lastServerActivityAt = Date.now();
      this.send(initialMessage);

      // Guard against sockets that open at TCP level but never return room:state
      this.handshakeTimer = window.setTimeout(() => {
        this.handshakeTimer = null;
        if (
          token === this.connToken &&
          !handshakeConfirmed &&
          this.ws === ws &&
          (typeof document === 'undefined' || document.visibilityState === 'visible')
        ) {
          localTimeoutClose = true;
          try {
            ws.close(WS_CLOSE_CODES.NORMAL, 'Client handshake timeout');
          } catch {
            // ignore
          }
        }
      }, HANDSHAKE_TIMEOUT_MS);

      this.heartbeatTimer = window.setInterval(() => {
        if (this.ws !== ws || ws.readyState !== WebSocket.OPEN) return;
        const isVisible =
          typeof document === 'undefined' || document.visibilityState === 'visible';
        if (isVisible && Date.now() - this.lastServerActivityAt > LIVENESS_TIMEOUT_MS) {
          localTimeoutClose = true;
          try {
            ws.close(WS_CLOSE_CODES.NORMAL, 'Client liveness timeout');
          } catch {
            // ignore
          }
          return;
        }
        this.send({ type: 'ping', ts: Date.now() });
      }, HEARTBEAT_INTERVAL_MS);
    };

    ws.onmessage = (event) => {
      if (token !== this.connToken) return;
      if (typeof event.data !== 'string') return;
      let msg: ServerMessage;
      try {
        msg = JSON.parse(event.data) as ServerMessage;
      } catch {
        return;
      }
      this.lastServerActivityAt = Date.now();
      if (msg.type === 'room:state') {
        if (!handshakeConfirmed) {
          handshakeConfirmed = true;
          if (this.handshakeTimer !== null) {
            window.clearTimeout(this.handshakeTimer);
            this.handshakeTimer = null;
          }
          this.reconnectAttempt = 0;
          this.setStatus('connected');
        }
        if (this.session) {
          this.session.roomCode = msg.payload.roomCode;
          this.session.playerId = msg.payload.selfId;
          if (msg.payload.selfPrivate?.reconnectToken) {
            this.session.reconnectToken = msg.payload.selfPrivate.reconnectToken;
          }
        }
        if (msg.payload.phase !== 'battle') {
          this.pendingSnapshots = [];
          this.latestBattlePrivate = null;
        }
        highlightBuffer.sync(msg.payload);
        this.listeners.onRoomState?.(msg.payload);
      } else if (msg.type === 'battle:snapshot') {
        highlightBuffer.ingest(msg.snapshot);
        const receivedAt = performance.now();
        if (this.battleListeners.size > 0) {
          for (const listener of this.battleListeners) {
            listener(msg.snapshot, receivedAt);
          }
        } else {
          this.pendingSnapshots.push({ snapshot: msg.snapshot, receivedAt });
          if (this.pendingSnapshots.length > 20) {
            this.pendingSnapshots.splice(0, this.pendingSnapshots.length - 20);
          }
        }
        this.listeners.onBattleSnapshot?.(msg.snapshot);
      } else if (msg.type === 'battle:private') {
        this.latestBattlePrivate = msg.state;
        for (const listener of this.battlePrivateListeners) {
          listener(msg.state);
        }
      } else if (msg.type === 'battle:horn') {
        for (const listener of this.battleHornListeners) {
          listener(msg.event);
        }
      } else if (msg.type === 'room:error') {
        receivedRoomError = true;
        this.listeners.onError?.(msg.message);
      }
    };

    ws.onclose = (event) => {
      if (token !== this.connToken) return;
      this.clearTimers();
      this.ws = null;

      if (this.manualClose) {
        this.setStatus('idle');
        return;
      }

      if (
        !localTimeoutClose &&
        (event.code === WS_CLOSE_CODES.ROOM_NOT_FOUND ||
          event.code === WS_CLOSE_CODES.IDLE_TIMEOUT ||
          event.code === WS_CLOSE_CODES.INVALID_ROOM_CODE ||
          event.code === WS_CLOSE_CODES.SESSION_REPLACED)
      ) {
        if (event.code === WS_CLOSE_CODES.SESSION_REPLACED) {
          this.listeners.onError?.('当前席位已在新标签页或设备重连，本窗口已断开');
        }
        this.session = null;
        this.pendingSnapshots = [];
        this.setStatus('idle');
        this.listeners.onSessionExpired?.();
        return;
      }

      if (event.code === WS_CLOSE_CODES.NORMAL && receivedRoomError) {
        this.setStatus('idle');
        return;
      }

      // Attempt automatic reconnect if we already had an active player session in this room
      if (this.session?.roomCode && this.session.playerId && this.session.reconnectToken) {
        const delay = RECONNECT_DELAYS_MS[this.reconnectAttempt];
        if (delay !== undefined) {
          this.reconnectAttempt++;
          this.setStatus('reconnecting');
          const { roomCode: code, name, playerId, reconnectToken } = this.session;
          this.reconnectTimer = window.setTimeout(() => {
            if (token !== this.connToken || this.manualClose) return;
            this.openSocket(code, {
              type: 'room:join',
              roomCode: code,
              name,
              reconnectPlayerId: playerId,
              reconnectToken,
            });
          }, delay);
          return;
        }
        this.listeners.onError?.('自动重连失败，可点击上方按钮手动重连或返回首页');
        this.setStatus('disconnected');
        return;
      }

      if (!openedOnce && !receivedRoomError) {
        this.listeners.onError?.('无法连接到游戏服务器，请检查网络');
      }
      this.setStatus('idle');
    };

    ws.onerror = () => {
      // onclose immediately follows onerror in browsers and handles status/reconnect
    };
  }
}

let clientInstance: TankClient | null = null;

export function getTankClient(): TankClient {
  if (!clientInstance) {
    clientInstance = new TankClient();
  }
  return clientInstance;
}

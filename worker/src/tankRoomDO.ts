import { DurableObject } from 'cloudflare:workers';
import {
  isValidRoomCode,
  normalizeRoomCode,
  type ServerMessage,
  WS_CLOSE_CODES,
} from '@tank-war/shared';
import { RoomManager } from '../../server/src/roomManager.js';
import {
  handleRawWsMessage,
  SocketRateTracker,
  type WsTransportHooks,
} from '../../server/src/wsDispatcher.js';

export interface Env {
  TANK_ROOMS: DurableObjectNamespace<TankRoomDO>;
  ASSETS?: Fetcher;
}

export class TankRoomDO extends DurableObject<Env> {
  private readonly sockets = new Map<string, WebSocket>();
  private readonly authTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly rateTracker = new SocketRateTracker();
  private readonly roomManager: RoomManager;
  private readonly transport: WsTransportHooks;
  private static readonly HANDSHAKE_TIMEOUT_MS = 15_000;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);

    this.transport = {
      send: (socketId, msg) => this.sendToSocket(socketId, msg),
      close: (socketId, code, reason) => this.closeSocket(socketId, code, reason),
    };

    this.roomManager = new RoomManager({
      sendRoomState: (socketId, payload) => {
        this.sendToSocket(socketId, { type: 'room:state', payload });
      },
      sendBattleSnapshot: (socketId, snapshot) => {
        this.sendToSocket(socketId, { type: 'battle:snapshot', snapshot });
      },
      sendBattlePrivate: (socketId, state) => {
        this.sendToSocket(socketId, { type: 'battle:private', state });
      },
      sendRaw: (socketId, rawJson) => {
        this.sendRawToSocket(socketId, rawJson);
      },
      sendError: (socketId, message) => {
        this.sendToSocket(socketId, { type: 'room:error', message });
      },
      closeSocket: (socketId, code, reason) => {
        this.closeSocket(socketId, code, reason);
      },
    });
  }

  isOccupied(roomCode: string): boolean {
    return this.roomManager.hasRoom(roomCode);
  }

  private sendToSocket(socketId: string, msg: ServerMessage): void {
    this.sendRawToSocket(socketId, JSON.stringify(msg));
  }

  private sendRawToSocket(socketId: string, rawJson: string): void {
    const ws = this.sockets.get(socketId);
    if (!ws) return;
    try {
      ws.send(rawJson);
    } catch {
      // Defer cleanup so sending errors inside a broadcast loop never re-enter broadcastRoomState
      queueMicrotask(() => this.cleanupSocket(socketId));
    }
  }

  private closeSocket(socketId: string, code: number = WS_CLOSE_CODES.NORMAL, reason = ''): void {
    const ws = this.sockets.get(socketId);
    if (!ws) return;
    try {
      ws.close(code, reason);
    } catch {
      // ignore
    }
  }

  private clearAuthTimer(socketId: string): void {
    const timer = this.authTimers.get(socketId);
    if (timer) {
      clearTimeout(timer);
      this.authTimers.delete(socketId);
    }
  }

  private cleanupSocket(socketId: string): void {
    this.clearAuthTimer(socketId);
    if (!this.sockets.has(socketId)) return;
    this.sockets.delete(socketId);
    this.rateTracker.delete(socketId);
    this.roomManager.detachSocket(socketId, false);
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const url = new URL(request.url);
    const match = url.pathname.match(/^\/ws\/room\/([^/]+)$/);
    if (!match) {
      return new Response('Invalid room path', { status: 404 });
    }

    const roomCode = normalizeRoomCode(decodeURIComponent(match[1]));
    if (!isValidRoomCode(roomCode)) {
      return new Response('Invalid room code', { status: 400 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    server.accept();
    const socketId = crypto.randomUUID();
    this.sockets.set(socketId, server);

    this.authTimers.set(
      socketId,
      setTimeout(() => {
        this.authTimers.delete(socketId);
        if (this.sockets.has(socketId) && !this.roomManager.isSocketBound(socketId)) {
          this.closeSocket(socketId, WS_CLOSE_CODES.IDLE_TIMEOUT, 'Handshake timeout');
          this.cleanupSocket(socketId);
        }
      }, TankRoomDO.HANDSHAKE_TIMEOUT_MS),
    );

    server.addEventListener('message', (event: MessageEvent) => {
      const rawText =
        typeof event.data === 'string'
          ? event.data
          : new TextDecoder().decode(event.data as ArrayBuffer);
      handleRawWsMessage(
        this.roomManager,
        this.transport,
        this.rateTracker,
        socketId,
        rawText,
        roomCode,
      );
      if (this.roomManager.isSocketBound(socketId)) {
        this.clearAuthTimer(socketId);
      }
    });

    server.addEventListener('close', () => {
      this.cleanupSocket(socketId);
    });

    server.addEventListener('error', () => {
      this.cleanupSocket(socketId);
    });

    return new Response(null, { status: 101, webSocket: client });
  }
}

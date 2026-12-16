import crypto from 'crypto';
import cors from 'cors';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  isValidRoomCode,
  normalizeRoomCode,
  type ServerMessage,
  WS_CLOSE_CODES,
} from '@tank-war/shared';
import { RoomManager } from './roomManager.js';
import { handleRawWsMessage, SocketRateTracker } from './wsDispatcher.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3001);

const app = express();
app.use(cors());
app.use(express.json());

const sockets = new Map<string, WebSocket>();
const authTimers = new Map<string, ReturnType<typeof setTimeout>>();
const rateTracker = new SocketRateTracker();
const HANDSHAKE_TIMEOUT_MS = 15_000;

function clearAuthTimer(socketId: string): void {
  const timer = authTimers.get(socketId);
  if (timer) {
    clearTimeout(timer);
    authTimers.delete(socketId);
  }
}

function cleanupSocket(socketId: string): void {
  clearAuthTimer(socketId);
  if (!sockets.has(socketId)) return;
  sockets.delete(socketId);
  rateTracker.delete(socketId);
  roomManager.detachSocket(socketId, false);
}

function sendRawToSocket(socketId: string, rawJson: string): void {
  const ws = sockets.get(socketId);
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(rawJson);
  } catch {
    // Schedule idempotent cleanup outside broadcast iteration stack
    queueMicrotask(() => cleanupSocket(socketId));
  }
}

function sendToSocket(socketId: string, msg: ServerMessage): void {
  sendRawToSocket(socketId, JSON.stringify(msg));
}

function closeSocket(socketId: string, code: number = WS_CLOSE_CODES.NORMAL, reason = ''): void {
  const ws = sockets.get(socketId);
  if (!ws) return;
  try {
    ws.close(code, reason);
  } catch {
    // ignore
  }
}

const roomManager = new RoomManager({
  sendRoomState(socketId, payload) {
    sendToSocket(socketId, { type: 'room:state', payload });
  },
  sendBattleSnapshot(socketId, snapshot) {
    sendToSocket(socketId, { type: 'battle:snapshot', snapshot });
  },
  sendBattlePrivate(socketId, state) {
    sendToSocket(socketId, { type: 'battle:private', state });
  },
  sendRaw(socketId, rawJson) {
    sendRawToSocket(socketId, rawJson);
  },
  sendError(socketId, message) {
    sendToSocket(socketId, { type: 'room:error', message });
  },
  closeSocket(socketId, code, reason) {
    closeSocket(socketId, code, reason);
  },
});

const transport = {
  send: sendToSocket,
  close: closeSocket,
};

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'tank-war-server', runtime: 'node' });
});

app.post('/api/rooms', (_req, res) => {
  const roomCode = roomManager.generateAvailableCode();
  res.json({ ok: true, roomCode });
});

// Serve built client static files in production mode
const clientDistDir = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDistDir)) {
  app.use(express.static(clientDistDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/ws/') || req.path.startsWith('/api/')) {
      return next();
    }
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true, maxPayload: 16384 });

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  const match = url.pathname.match(/^\/ws\/room\/([^/]+)$/);
  if (!match) {
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
    return;
  }

  const roomCode = normalizeRoomCode(decodeURIComponent(match[1]));
  if (!isValidRoomCode(roomCode)) {
    socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
    socket.destroy();
    return;
  }

  wss.handleUpgrade(req, socket, head, (ws) => {
    const socketId = crypto.randomUUID();
    sockets.set(socketId, ws);

    // Close idle connections that never join or create a room
    authTimers.set(
      socketId,
      setTimeout(() => {
        authTimers.delete(socketId);
        if (sockets.has(socketId) && !roomManager.isSocketBound(socketId)) {
          closeSocket(socketId, WS_CLOSE_CODES.IDLE_TIMEOUT, 'Handshake timeout');
          cleanupSocket(socketId);
        }
      }, HANDSHAKE_TIMEOUT_MS),
    );

    ws.on('message', (data) => {
      const rawText = typeof data === 'string' ? data : data.toString('utf8');
      handleRawWsMessage(roomManager, transport, rateTracker, socketId, rawText, roomCode);
      if (roomManager.isSocketBound(socketId)) {
        clearAuthTimer(socketId);
      }
    });

    const cleanup = () => cleanupSocket(socketId);

    ws.on('close', cleanup);
    ws.on('error', cleanup);
  });
});

server.listen(PORT, () => {
  console.log(`[Tank War Server] Listening on http://localhost:${PORT}`);
});

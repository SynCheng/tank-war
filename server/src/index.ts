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
import { AccountService } from './account/accountService.js';
import {
  extractSessionTokenFromCookie,
  handleAccountApiRequest,
} from './account/httpHandler.js';
import { createMailer } from './account/mailer.js';
import {
  isHttpMutationAllowed,
  isOriginTrusted,
  isWebSocketOriginAllowed,
  parseAllowedOriginsEnv,
  type OriginPolicyConfig,
} from './account/originPolicy.js';
import { NodeSqliteExecutor } from './account/sqliteStore.js';
import { RoomManager } from './roomManager.js';
import { handleRawWsMessage, SocketRateTracker } from './wsDispatcher.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3001);
const IS_PROD = process.env.NODE_ENV === 'production';
const DB_PATH = process.env.TANKWAR_DB_PATH || path.resolve(__dirname, '../data/tankwar.sqlite');
const ORIGIN_POLICY: OriginPolicyConfig = {
  publicOrigin: process.env.PUBLIC_ORIGIN?.trim() || undefined,
  allowedOrigins: parseAllowedOriginsEnv(process.env.ALLOWED_ORIGINS),
  allowLocalhostDev: !IS_PROD,
};

const sqliteExecutor = new NodeSqliteExecutor(DB_PATH);
const mailer = createMailer({
  resendApiKey: process.env.RESEND_API_KEY,
  fromAddress: process.env.MAILER_FROM,
  devExposeLinks: !IS_PROD,
});
const accountService = new AccountService(sqliteExecutor, {
  redeemCodeSha256: process.env.REDEEM_CODE_SHA256,
  mailer,
});
void accountService
  .ensureSchema()
  .then(() => accountService.retryPendingMatchRewards())
  .then((replayed) => {
    if (replayed > 0) {
      console.log(`[AccountService] Replayed ${replayed} pending match reward(s) on startup`);
    }
  })
  .catch((err) => {
    console.error('[AccountService] Startup schema/replay failed:', err);
  });

const inFlightSettlements = new Set<Promise<unknown>>();

const app = express();
app.disable('x-powered-by');
const rawTrustProxy = (process.env.TRUST_PROXY ?? '').trim().toLowerCase();
if (rawTrustProxy === 'true') {
  app.set('trust proxy', 1);
} else if (rawTrustProxy && /^\d+$/.test(rawTrustProxy) && Number(rawTrustProxy) > 0) {
  app.set('trust proxy', Number(rawTrustProxy));
}
const TRUST_PROXY_ENABLED = Boolean(app.get('trust proxy'));

const CSP_POLICY =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' ws: wss:; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'";

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Content-Security-Policy', CSP_POLICY);
  next();
});

const roomCreateHits = new Map<string, { count: number; resetAt: number }>();
function checkRoomCreateRateLimit(ip: string): boolean {
  const now = Date.now();
  const windowMs = 60_000;
  const maxPerMin = 24;
  if (roomCreateHits.size > 2048) {
    for (const [k, v] of roomCreateHits) {
      if (v.resetAt <= now) roomCreateHits.delete(k);
    }
  }
  const cur = roomCreateHits.get(ip);
  if (!cur || cur.resetAt <= now) {
    roomCreateHits.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  cur.count++;
  return cur.count <= maxPerMin;
}

app.use((req, res, next) => {
  const originHeader = req.headers.origin;
  if (!originHeader) {
    next();
    return;
  }
  const proto = TRUST_PROXY_ENABLED ? req.protocol : 'http';
  const host = req.headers.host ?? `localhost:${PORT}`;
  let reqUrl: URL;
  try {
    reqUrl = new URL(`${proto}://${host}${req.originalUrl}`);
  } catch {
    res.status(400).json({ ok: false, message: '无效请求地址' });
    return;
  }
  if (isOriginTrusted(originHeader, reqUrl, ORIGIN_POLICY)) {
    cors({ origin: originHeader, credentials: true })(req, res, next);
    return;
  }
  if (req.method === 'OPTIONS') {
    res.status(403).end();
    return;
  }
  next();
});
app.use(express.json({ limit: '32kb' }));
app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.too.large') {
    res.status(413).json({ ok: false, message: '请求体过大' });
    return;
  }
  if (err instanceof SyntaxError) {
    res.status(400).json({ ok: false, message: '无效 JSON 请求体' });
    return;
  }
  next(err);
});

const sockets = new Map<string, WebSocket>();
const socketProfiles = new Map<string, string>();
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
  socketProfiles.delete(socketId);
  rateTracker.delete(socketId);
  roomManager.detachSocket(socketId, false);
}

function sendRawToSocket(socketId: string, rawJson: string): void {
  const ws = sockets.get(socketId);
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(rawJson);
  } catch {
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

const roomManager = new RoomManager(
  {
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
  },
  {
    onMatchSettled(events) {
      const task = accountService
        .applyMatchRewards(events)
        .catch((err) => {
          console.error('[AccountService] applyMatchRewards failed:', err);
        })
        .finally(() => {
          inFlightSettlements.delete(task);
        });
      inFlightSettlements.add(task);
    },
  },
);

const transport = {
  send: sendToSocket,
  close: closeSocket,
};

app.get('/api/health', async (_req, res) => {
  const pendingRewards = await accountService.getPendingRewardCount().catch(() => -1);
  res.json({
    ok: true,
    service: 'tank-war-server',
    runtime: 'node',
    cloudAccountEnabled: true,
    emailEnabled: mailer.isConfigured,
    pendingRewards,
  });
});

app.post('/api/rooms', (req, res) => {
  const proto = TRUST_PROXY_ENABLED ? req.protocol : 'http';
  const host = req.headers.host ?? `localhost:${PORT}`;
  let reqUrl: URL;
  try {
    reqUrl = new URL(`${proto}://${host}${req.originalUrl}`);
  } catch {
    res.status(400).json({ ok: false, message: '无效请求地址' });
    return;
  }
  const headers = new Headers();
  if (typeof req.headers.origin === 'string') headers.set('origin', req.headers.origin);
  if (typeof req.headers.referer === 'string') headers.set('referer', req.headers.referer);
  if (typeof req.headers['sec-fetch-site'] === 'string') {
    headers.set('sec-fetch-site', req.headers['sec-fetch-site']);
  }
  const checkReq = new Request(reqUrl.toString(), { method: 'POST', headers });
  if (!isHttpMutationAllowed(checkReq, reqUrl, ORIGIN_POLICY)) {
    res.status(403).json({ ok: false, message: '请求来源不受信任' });
    return;
  }
  const ip = req.ip || req.socket.remoteAddress || 'local';
  if (!checkRoomCreateRateLimit(ip)) {
    res.status(429).json({ ok: false, message: '创建房间过于频繁，请稍后再试' });
    return;
  }
  const roomCode = roomManager.generateAvailableCode();
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, roomCode });
});

// Bridge runtime-agnostic Account & Cosmetics Web Fetch handler onto Express
app.all(['/api/me', '/api/auth/*', '/api/cosmetics/*'], async (req, res) => {
  try {
    const proto = TRUST_PROXY_ENABLED ? req.protocol : 'http';
    const host = req.headers.host ?? `localhost:${PORT}`;
    const fullUrl = `${proto}://${host}${req.originalUrl}`;
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (k.toLowerCase() === 'content-length') continue;
      if (typeof v === 'string') headers.set(k, v);
      else if (Array.isArray(v)) headers.set(k, v.join(', '));
    }
    const fetchReq = new Request(fullUrl, {
      method: req.method,
      headers,
      ...(req.method !== 'GET' && req.method !== 'HEAD'
        ? { body: JSON.stringify(req.body ?? {}) }
        : {}),
    });
    const ip = req.ip || req.socket.remoteAddress || 'local';
    const fetchRes = await handleAccountApiRequest(fetchReq, accountService, ip, ORIGIN_POLICY);
    if (!fetchRes) {
      res.status(404).json({ ok: false, message: 'Not found' });
      return;
    }
    res.status(fetchRes.status);
    fetchRes.headers.forEach((val, key) => {
      res.setHeader(key, val);
    });
    res.send(await fetchRes.text());
  } catch (err) {
    console.error('[Account API Error]', err);
    res.status(500).json({ ok: false, message: '服务器内部错误' });
  }
});

// Serve built client static files in production mode with layered Cache-Control
const clientDistDir = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDistDir)) {
  app.use(
    express.static(clientDistDir, {
      setHeaders(res, filePath) {
        const normalized = filePath.replace(/\\/g, '/');
        if (normalized.endsWith('/index.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        } else if (normalized.includes('/assets/')) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else if (normalized.includes('/cosmetics/')) {
          res.setHeader('Cache-Control', 'public, max-age=2592000, stale-while-revalidate=86400');
        } else {
          res.setHeader('Cache-Control', 'public, max-age=3600');
        }
      },
    }),
  );
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/ws/') || req.path.startsWith('/api/')) {
      return next();
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true, maxPayload: 16384 });

server.on('upgrade', (req, socket, head) => {
  let url: URL;
  let roomCode: string;
  let sessionToken: string | null;
  try {
    const rawProto = TRUST_PROXY_ENABLED ? req.headers['x-forwarded-proto'] : undefined;
    const proto = rawProto ? String(rawProto).split(',')[0].trim() || 'http' : 'http';
    url = new URL(req.url ?? '/', `${proto}://${req.headers.host ?? `localhost:${PORT}`}`);

    // Enforce WebSocket Origin allowlist (S6)
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    const secFetchSite =
      typeof req.headers['sec-fetch-site'] === 'string' ? req.headers['sec-fetch-site'] : undefined;
    if (!isWebSocketOriginAllowed(originHeader, secFetchSite, url, ORIGIN_POLICY)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }

    const match = url.pathname.match(/^\/ws\/room\/([^/]+)$/);
    if (!match) {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    }

    roomCode = normalizeRoomCode(decodeURIComponent(match[1]));
    if (!isValidRoomCode(roomCode)) {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return;
    }

    sessionToken = extractSessionTokenFromCookie(req.headers.cookie);
  } catch {
    socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
    socket.destroy();
    return;
  }

  wss.handleUpgrade(req, socket, head, (ws) => {
    const socketId = crypto.randomUUID();
    sockets.set(socketId, ws);

    const profilePromise = accountService
      .resolveProfileIdFromToken(sessionToken)
      .then((pid) => {
        if (pid && sockets.has(socketId)) {
          socketProfiles.set(socketId, pid);
        }
        return pid;
      })
      .catch(() => null);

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
      void profilePromise.then((pid) => {
        if (!sockets.has(socketId)) return;
        handleRawWsMessage(
          roomManager,
          transport,
          rateTracker,
          socketId,
          rawText,
          roomCode,
          socketProfiles.get(socketId) ?? pid ?? undefined,
        );
        if (roomManager.isSocketBound(socketId)) {
          clearAuthTimer(socketId);
        }
      });
    });

    const cleanup = () => cleanupSocket(socketId);

    ws.on('close', cleanup);
    ws.on('error', cleanup);
  });
});

server.listen(PORT, () => {
  console.log(`[Tank War Server] Listening on http://localhost:${PORT}`);
});

let shuttingDown = false;
function gracefulShutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[Tank War Server] Received ${signal}, closing ${sockets.size} socket(s) and draining ${inFlightSettlements.size} settlement(s)...`);

  // Proactively close open WebSocket connections so server.close() finishes promptly
  for (const [sid, ws] of Array.from(sockets.entries())) {
    try {
      ws.close(WS_CLOSE_CODES.NORMAL, 'Server shutting down');
    } catch {
      // ignore
    }
    cleanupSocket(sid);
  }

  let exited = false;
  const closeAndExit = () => {
    if (exited) return;
    exited = true;
    void Promise.allSettled(Array.from(inFlightSettlements)).finally(() => {
      try {
        sqliteExecutor.close();
      } catch {
        // ignore
      }
      process.exit(0);
    });
  };
  server.close(closeAndExit);
  setTimeout(closeAndExit, 5000).unref();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

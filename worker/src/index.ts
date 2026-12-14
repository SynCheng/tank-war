import {
  isValidRoomCode,
  normalizeRoomCode,
  ROOM_CODE_CHARS,
  ROOM_CODE_LENGTH,
} from '@tank-war/shared';
import { type Env, TankRoomDO } from './tankRoomDO.js';

export { TankRoomDO };

function generateCryptoRoomCode(): string {
  const bytes = new Uint8Array(ROOM_CODE_LENGTH);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    out += ROOM_CODE_CHARS[bytes[i] % ROOM_CODE_CHARS.length];
  }
  return out;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    try {
      if (url.pathname === '/api/health' && request.method === 'GET') {
        return jsonResponse({
          ok: true,
          service: 'tank-war-worker',
          runtime: 'cloudflare-workers',
        });
      }

      if (url.pathname === '/api/rooms' && request.method === 'POST') {
        for (let attempt = 0; attempt < 10; attempt++) {
          const code = generateCryptoRoomCode();
          const stub = env.TANK_ROOMS.getByName(code, { locationHint: 'apac' });
          const occupied = await stub.isOccupied(code);
          if (!occupied) {
            return jsonResponse({ ok: true, roomCode: code });
          }
        }
        return jsonResponse({ ok: false, message: '房间分配繁忙，请稍后重试' }, 503);
      }

      const wsMatch = url.pathname.match(/^\/ws\/room\/([^/]+)$/);
      if (wsMatch) {
        if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
          return new Response('Expected WebSocket upgrade', { status: 426 });
        }
        const roomCode = normalizeRoomCode(decodeURIComponent(wsMatch[1]));
        if (!isValidRoomCode(roomCode)) {
          return new Response('Invalid room code', { status: 400 });
        }
        const stub = env.TANK_ROOMS.getByName(roomCode, { locationHint: 'apac' });
        return await stub.fetch(request);
      }

      if (env.ASSETS) {
        return await env.ASSETS.fetch(request);
      }

      return new Response('Not Found', { status: 404 });
    } catch (err) {
      console.error(
        JSON.stringify({
          event: 'worker_unhandled_error',
          path: url.pathname,
          method: request.method,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
      return jsonResponse({ ok: false, message: '服务器内部错误' }, 500);
    }
  },
} satisfies ExportedHandler<Env>;

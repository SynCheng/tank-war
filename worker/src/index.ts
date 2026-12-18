import {
  isValidRoomCode,
  normalizeRoomCode,
  ROOM_CODE_CHARS,
  ROOM_CODE_LENGTH,
} from '@tank-war/shared';
import { AccountService } from '../../server/src/account/accountService.js';
import { handleAccountApiRequest } from '../../server/src/account/httpHandler.js';
import { createMailer } from '../../server/src/account/mailer.js';
import {
  isWebSocketOriginAllowed,
  parseAllowedOriginsEnv,
  type OriginPolicyConfig,
} from '../../server/src/account/originPolicy.js';
import { D1SqlExecutor } from './d1Store.js';
import { type Env, TankRoomDO } from './tankRoomDO.js';

export { TankRoomDO };

function getWorkerOriginPolicy(env: Env): OriginPolicyConfig {
  return {
    publicOrigin: env.PUBLIC_ORIGIN?.trim() || undefined,
    allowedOrigins: parseAllowedOriginsEnv(env.ALLOWED_ORIGINS),
    allowLocalhostDev: false,
  };
}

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
          cloudAccountEnabled: Boolean(env.DB),
          emailEnabled: Boolean(env.RESEND_API_KEY?.trim()),
        });
      }

      if (
        url.pathname === '/api/me' ||
        url.pathname.startsWith('/api/auth/') ||
        url.pathname.startsWith('/api/cosmetics/')
      ) {
        if (!env.DB) {
          return jsonResponse(
            { ok: false, message: '云存档数据库暂未绑定，请稍后重试或使用游客模式游玩' },
            503,
          );
        }
        const service = new AccountService(new D1SqlExecutor(env.DB), {
          redeemCodeSha256: env.REDEEM_CODE_SHA256,
          mailer: createMailer({
            resendApiKey: env.RESEND_API_KEY,
            fromAddress: env.MAILER_FROM,
          }),
        });
        const clientIp = request.headers.get('CF-Connecting-IP') || 'edge';
        const res = await handleAccountApiRequest(
          request,
          service,
          clientIp,
          getWorkerOriginPolicy(env),
        );
        if (res) return res;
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
        if (
          !isWebSocketOriginAllowed(
            request.headers.get('Origin'),
            request.headers.get('Sec-Fetch-Site'),
            url,
            getWorkerOriginPolicy(env),
          )
        ) {
          return new Response('Forbidden origin', { status: 403 });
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

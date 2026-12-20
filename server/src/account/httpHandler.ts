import type { AccountService, IssuedSessionCookie, ServiceResult } from './accountService.js';
import {
  isHttpMutationAllowed,
  resolveCanonicalOrigin,
  type OriginPolicyConfig,
} from './originPolicy.js';

export const SESSION_COOKIE_NAME = 'tankwar_sid';

export function parseCookieHeader(cookieHeader: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function extractSessionTokenFromCookie(cookieHeader: string | null | undefined): string | null {
  const map = parseCookieHeader(cookieHeader);
  return map[SESSION_COOKIE_NAME] || null;
}

export function buildSetCookieHeader(
  session: IssuedSessionCookie | null,
  isHttps: boolean,
): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${session ? encodeURIComponent(session.token) : ''}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (isHttps) parts.push('Secure');
  if (!session) {
    parts.push('Max-Age=0');
  } else if (typeof session.maxAgeSec === 'number') {
    parts.push(`Max-Age=${session.maxAgeSec}`);
  }
  return parts.join('; ');
}

function toJsonResponse<T>(
  result: ServiceResult<T>,
  isHttps: boolean,
): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  if (result.setSession) {
    headers.set('Set-Cookie', buildSetCookieHeader(result.setSession, isHttps));
  } else if (result.clearSession) {
    headers.set('Set-Cookie', buildSetCookieHeader(null, isHttps));
  }
  return new Response(JSON.stringify(result.body), {
    status: result.status ?? 200,
    headers,
  });
}

const MAX_JSON_BODY_BYTES = 32 * 1024;

class BodyTooLargeError extends Error {
  constructor() {
    super('PAYLOAD_TOO_LARGE');
  }
}

async function readJsonBody(req: Request): Promise<Record<string, unknown>> {
  const lenHeader = req.headers.get('content-length');
  if (lenHeader) {
    const n = Number(lenHeader);
    if (Number.isFinite(n) && n > MAX_JSON_BODY_BYTES) {
      throw new BodyTooLargeError();
    }
  }
  const raw = await req.text();
  if (raw.length > MAX_JSON_BODY_BYTES) {
    throw new BodyTooLargeError();
  }
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * Runtime-agnostic Web Fetch handler for `/api/me`, `/api/auth/*`, and `/api/cosmetics/*`.
 * Works natively in Cloudflare Workers and via Express adapter in Node.js.
 */
export async function handleAccountApiRequest(
  req: Request,
  service: AccountService,
  clientIp = 'local',
  originPolicy?: OriginPolicyConfig,
): Promise<Response | null> {
  const url = new URL(req.url);
  const path = url.pathname;
  if (
    path !== '/api/me' &&
    !path.startsWith('/api/auth/') &&
    !path.startsWith('/api/cosmetics/')
  ) {
    return null;
  }

  const forwardedProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  const isHttps = url.protocol === 'https:' || forwardedProto === 'https';

  // CSRF & Origin validation on all state-mutating endpoints (S6)
  if (req.method !== 'GET' && req.method !== 'HEAD' && !isHttpMutationAllowed(req, url, originPolicy)) {
    return toJsonResponse({ status: 403, body: { ok: false, message: '请求来源不受信任' } }, isHttps);
  }

  const canonicalOrigin = resolveCanonicalOrigin(url, originPolicy);
  const sessionToken = extractSessionTokenFromCookie(req.headers.get('Cookie'));

  try {
  if (path === '/api/me' && req.method === 'GET') {
    return toJsonResponse(await service.getMe(sessionToken), isHttps);
  }

  if (path === '/api/auth/guest' && req.method === 'POST') {
    const body = await readJsonBody(req);
    return toJsonResponse(
      await service.ensureGuestSession({
        sessionToken,
        displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
        ipKey: clientIp,
      }),
      isHttps,
    );
  }

  if (path === '/api/auth/register' && req.method === 'POST') {
    const body = await readJsonBody(req);
    return toJsonResponse(
      await service.register({
        sessionToken,
        username: String(body.username ?? ''),
        password: String(body.password ?? ''),
        displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
        rememberMe: body.rememberMe !== false,
        ipKey: clientIp,
      }),
      isHttps,
    );
  }

  if (path === '/api/auth/login-preview' && req.method === 'POST') {
    const body = await readJsonBody(req);
    return toJsonResponse(
      await service.previewLogin({
        sessionToken,
        username: String(body.username ?? ''),
        password: String(body.password ?? ''),
        rememberMe: body.rememberMe !== false,
        ipKey: clientIp,
      }),
      isHttps,
    );
  }

  if (path === '/api/auth/login-confirm' && req.method === 'POST') {
    const body = await readJsonBody(req);
    return toJsonResponse(
      await service.confirmLogin({
        sessionToken,
        username: String(body.username ?? ''),
        password: String(body.password ?? ''),
        rememberMe: body.rememberMe !== false,
        ipKey: clientIp,
      }),
      isHttps,
    );
  }

  if (path === '/api/auth/logout' && req.method === 'POST') {
    return toJsonResponse(await service.logout(sessionToken, false), isHttps);
  }

  if (path === '/api/auth/logout-all' && req.method === 'POST') {
    return toJsonResponse(await service.logout(sessionToken, true), isHttps);
  }

  if (path === '/api/auth/change-password' && req.method === 'POST') {
    const body = await readJsonBody(req);
    return toJsonResponse(
      await service.changePassword({
        sessionToken,
        currentPassword: String(body.currentPassword ?? ''),
        newPassword: String(body.newPassword ?? ''),
        ipKey: clientIp,
      }),
      isHttps,
    );
  }

  if (path === '/api/auth/email/bind' && req.method === 'POST') {
    const body = await readJsonBody(req);
    return toJsonResponse(
      await service.bindEmail({
        sessionToken,
        currentPassword: String(body.currentPassword ?? ''),
        email: String(body.email ?? ''),
        originUrl: canonicalOrigin,
        ipKey: clientIp,
      }),
      isHttps,
    );
  }

  if (path === '/api/auth/email/verify' && req.method === 'POST') {
    const body = await readJsonBody(req);
    return toJsonResponse(await service.verifyEmailToken(String(body.token ?? '')), isHttps);
  }

  if (path === '/api/auth/password/forgot' && req.method === 'POST') {
    const body = await readJsonBody(req);
    return toJsonResponse(
      await service.requestPasswordReset({
        identifier: String(body.identifier ?? ''),
        originUrl: canonicalOrigin,
        ipKey: clientIp,
      }),
      isHttps,
    );
  }

  if (path === '/api/auth/password/reset' && req.method === 'POST') {
    const body = await readJsonBody(req);
    return toJsonResponse(
      await service.confirmPasswordReset({
        token: String(body.token ?? ''),
        newPassword: String(body.newPassword ?? ''),
      }),
      isHttps,
    );
  }

  if (path === '/api/cosmetics/equip' && req.method === 'POST') {
    const body = await readJsonBody(req);
    return toJsonResponse(
      await service.equipCosmetics({
        sessionToken,
        posterId: typeof body.posterId === 'string' ? body.posterId : undefined,
        boardId: typeof body.boardId === 'string' ? body.boardId : undefined,
        displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
        expectedVersion:
          typeof body.expectedVersion === 'number' && Number.isInteger(body.expectedVersion)
            ? body.expectedVersion
            : undefined,
      }),
      isHttps,
    );
  }

  if (path === '/api/cosmetics/redeem' && req.method === 'POST') {
    const body = await readJsonBody(req);
    return toJsonResponse(
      await service.redeemCode({
        sessionToken,
        rawCode: String(body.code ?? ''),
        displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
        ipKey: clientIp,
      }),
      isHttps,
    );
  }

  return toJsonResponse({ status: 404, body: { ok: false, message: '接口不存在' } }, isHttps);
  } catch (err) {
    if (err instanceof BodyTooLargeError) {
      return toJsonResponse({ status: 413, body: { ok: false, message: '请求体过大' } }, isHttps);
    }
    throw err;
  }
}

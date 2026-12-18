export interface OriginPolicyConfig {
  /** Canonical public site origin used for email links and trusted origin checks (e.g. "https://tankwar.bond") */
  publicOrigin?: string;
  /** Additional explicitly allowed origins (comma-separated or string array) */
  allowedOrigins?: readonly string[];
  /** Allow cross-port localhost/127.0.0.1 origins during local Vite dev (never true in production) */
  allowLocalhostDev?: boolean;
}

function normalizeOrigin(raw: string | undefined | null): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    return new URL(raw.trim()).origin;
  } catch {
    return null;
  }
}

export function parseAllowedOriginsEnv(raw: string | undefined): string[] {
  if (!raw) return [];
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const norm = normalizeOrigin(part);
    if (norm) out.push(norm);
  }
  return out;
}

function isLocalhostHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

export function isOriginTrusted(
  originHeader: string | null | undefined,
  requestUrl: URL,
  config?: OriginPolicyConfig,
): boolean {
  const norm = normalizeOrigin(originHeader);
  if (!norm) return false;

  if (norm === requestUrl.origin) return true;

  const publicNorm = normalizeOrigin(config?.publicOrigin);
  if (publicNorm && norm === publicNorm) return true;

  if (config?.allowedOrigins) {
    for (const candidate of config.allowedOrigins) {
      const allowedNorm = normalizeOrigin(candidate);
      if (allowedNorm && norm === allowedNorm) return true;
    }
  }

  if (config?.allowLocalhostDev) {
    try {
      const parsed = new URL(norm);
      if (isLocalhostHost(parsed.hostname) && isLocalhostHost(requestUrl.hostname)) {
        return true;
      }
    } catch {
      return false;
    }
  }

  return false;
}

/**
 * Validates state-mutating HTTP requests (POST/PUT/PATCH/DELETE) against CSRF and cross-site origins.
 */
export function isHttpMutationAllowed(
  req: Request,
  requestUrl: URL,
  config?: OriginPolicyConfig,
): boolean {
  const fetchSite = req.headers.get('Sec-Fetch-Site')?.trim().toLowerCase();
  if (fetchSite === 'cross-site') {
    return false;
  }

  const origin = req.headers.get('Origin');
  if (origin) {
    return isOriginTrusted(origin, requestUrl, config);
  }

  const referer = req.headers.get('Referer');
  if (referer) {
    return isOriginTrusted(referer, requestUrl, config);
  }

  // Browser fetch requests without Origin or Referer are rejected unless explicitly same-origin
  const fetchMode = req.headers.get('Sec-Fetch-Mode')?.trim().toLowerCase();
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
    return false;
  }
  if (fetchMode && fetchSite !== 'same-origin') {
    return false;
  }

  // In strict production mode, reject browser-looking cookie-authenticated writes missing Origin/Referer
  const hasCookie = Boolean(req.headers.get('Cookie'));
  const hasUserAgent = /mozilla|chrome|safari|firefox|edge/i.test(req.headers.get('User-Agent') ?? '');
  if (hasCookie && hasUserAgent && !fetchSite) {
    return false;
  }

  return true;
}

/**
 * Validates WebSocket upgrade requests against Origin allowlist (RFC 6455 browsers always send Origin).
 */
export function isWebSocketOriginAllowed(
  originHeader: string | null | undefined,
  secFetchSiteHeader: string | null | undefined,
  requestUrl: URL,
  config?: OriginPolicyConfig,
): boolean {
  const fetchSite = secFetchSiteHeader?.trim().toLowerCase();
  if (fetchSite === 'cross-site') {
    return false;
  }
  if (originHeader) {
    return isOriginTrusted(originHeader, requestUrl, config);
  }
  // Allow non-browser / CLI / internal tests without Origin header as long as not flagged cross-site
  return true;
}

/**
 * Resolves the canonical public origin for outbound links (email verification & password reset).
 * Never trusts spoofed Host headers when PUBLIC_ORIGIN is configured.
 */
export function resolveCanonicalOrigin(requestUrl: URL, config?: OriginPolicyConfig): string {
  const publicNorm = normalizeOrigin(config?.publicOrigin);
  return publicNorm ?? requestUrl.origin;
}

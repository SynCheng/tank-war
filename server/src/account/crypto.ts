/**
 * Pure Web Crypto password hashing, token generation, and SHA-256 helpers.
 * Runs identically in both Cloudflare Workers and Node.js v22+ with zero native addons.
 */

const textEncoder = new TextEncoder();

// Cloudflare Workers Web Crypto supports up to 100,000 PBKDF2 iterations cleanly.
const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_KEY_BITS = 256;

// SHA-256 hex digest of the default agreed unified redeem code (never stored in plaintext in code).
export const DEFAULT_REDEEM_CODE_SHA256 =
  'e3ed920a5efdd0a02de06a987fd7e47689b079bbc6578cb48f407c8801868e7b';

const COMMON_WEAK_PASSWORDS = new Set([
  '12345678',
  '123456789',
  '1234567890',
  'password',
  'password123',
  'qwerty123',
  '11111111',
  '00000000',
  '88888888',
  'abc12345',
  'admin123',
  'tankwar123',
]);

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function constantTimeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function generateUuid(): string {
  return globalThis.crypto.randomUUID();
}

export function generateRandomToken(numBytes = 32): string {
  const buf = new Uint8Array(numBytes);
  globalThis.crypto.getRandomValues(buf);
  return bytesToHex(buf);
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', textEncoder.encode(input));
  return bytesToHex(new Uint8Array(digest));
}

export function validatePasswordStrength(password: string): string | null {
  if (typeof password !== 'string') return '请输入密码';
  if (password.length < 8) return '密码长度至少需要 8 位';
  if (password.length > 128) return '密码长度不能超过 128 位';
  if (COMMON_WEAK_PASSWORDS.has(password.toLowerCase())) {
    return '该密码过于常见，请换一个更安全的口令';
  }
  if (/^(.)\1+$/.test(password)) {
    return '密码不能全部由相同字符组成';
  }
  return null;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  globalThis.crypto.getRandomValues(salt);
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    textEncoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const derived = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    PBKDF2_KEY_BITS,
  );
  return `$v1$pbkdf2-sha256$${PBKDF2_ITERATIONS}$${bytesToBase64(salt)}$${bytesToBase64(new Uint8Array(derived))}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  // Expected: ['', 'v1', 'pbkdf2-sha256', iterations, saltB64, hashB64]
  if (parts.length !== 6 || parts[1] !== 'v1' || parts[2] !== 'pbkdf2-sha256') {
    return false;
  }
  const iterations = Number(parts[3]);
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 1_000_000) {
    return false;
  }
  try {
    const salt = base64ToBytes(parts[4]);
    const expected = base64ToBytes(parts[5]);
    const keyMaterial = await globalThis.crypto.subtle.importKey(
      'raw',
      textEncoder.encode(password),
      'PBKDF2',
      false,
      ['deriveBits'],
    );
    const derived = await globalThis.crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: salt as BufferSource,
        iterations,
        hash: 'SHA-256',
      },
      keyMaterial,
      expected.length * 8,
    );
    return constantTimeEqualBytes(new Uint8Array(derived), expected);
  } catch {
    return false;
  }
}

export async function verifyRedeemCodeHash(
  rawCode: string,
  expectedSha256Hex?: string,
): Promise<boolean> {
  const normalized = rawCode.trim().toLowerCase();
  if (!normalized || normalized.length > 64) return false;
  const target = (expectedSha256Hex || DEFAULT_REDEEM_CODE_SHA256).trim().toLowerCase();
  const actual = await sha256Hex(normalized);
  return constantTimeEqualHex(actual, target);
}

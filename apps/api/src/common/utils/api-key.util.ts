import { createHash, randomBytes, timingSafeEqual } from 'crypto';

export const API_KEY_PREFIX_LIVE = 'cp_live';
export const API_KEY_PREFIX_TEST = 'cp_test';

export interface GeneratedApiKey {
  /** Full secret, shown to the user exactly once. */
  key: string;
  /** Public, non-secret identifier used for lookup. */
  prefix: string;
  /** SHA-256(pepper + key) — the only value persisted. */
  hash: string;
  last4: string;
}

export function generateApiKey(pepper: string, mode: 'live' | 'test' = 'live'): GeneratedApiKey {
  const prefix = randomBytes(6).toString('hex');
  const secret = randomBytes(24).toString('base64url');
  const key = `${mode === 'live' ? API_KEY_PREFIX_LIVE : API_KEY_PREFIX_TEST}_${prefix}_${secret}`;
  return { key, prefix, hash: hashApiKey(key, pepper), last4: secret.slice(-4) };
}

export function hashApiKey(key: string, pepper: string): string {
  return createHash('sha256').update(`${pepper}:${key}`).digest('hex');
}

export function extractPrefix(key: string): string | null {
  const parts = key.split('_');
  if (parts.length < 3) return null;
  if (parts[0] !== 'cp') return null;
  if (parts[1] !== 'live' && parts[1] !== 'test') return null;
  return parts[2] || null;
}

export function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

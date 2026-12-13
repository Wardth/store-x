import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

import { getServerEnv } from '@/lib/env';
import { AppError } from '@/lib/errors';

/** HMAC-SHA256 used for OTP codes, session tokens and webhook signatures. */
export function hmacHex(value: string, secret?: string): string {
  const key = secret ?? getServerEnv().authSecret;
  return createHmac('sha256', key).update(value).digest('hex');
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function sha512Hex(value: string): string {
  return createHash('sha512').update(value).digest('hex');
}

/** Constant-time comparison for hex digests. */
export function safeCompare(a: string, b: string): boolean {
  const bufferA = Buffer.from(a, 'utf8');
  const bufferB = Buffer.from(b, 'utf8');
  if (bufferA.length !== bufferB.length) return false;
  return timingSafeEqual(bufferA, bufferB);
}

export function generateNumericCode(length: number): string {
  let code = '';
  for (let index = 0; index < length; index += 1) {
    code += String(randomInt(0, 10));
  }
  return code;
}

export function generateSessionToken(): string {
  return randomBytes(32).toString('hex');
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return request.headers.get('x-real-ip') ?? 'unknown';
}

/**
 * Lightweight CSRF defence for state-changing API calls:
 * browsers always send Origin on cross-site/same-site fetch POSTs, so a
 * mismatched origin (or an explicit cross-site request) is rejected.
 */
export function assertSameOrigin(request: Request): void {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return;

  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite === 'cross-site') {
    throw new AppError('forbidden');
  }

  const origin = request.headers.get('origin');
  if (!origin) return; // Non-browser clients (curl, webhooks) have no Origin header.

  const host = request.headers.get('host');
  if (!host) throw new AppError('forbidden');

  try {
    const originHost = new URL(origin).host;
    if (originHost !== host) {
      throw new AppError('forbidden');
    }
  } catch {
    throw new AppError('forbidden');
  }
}

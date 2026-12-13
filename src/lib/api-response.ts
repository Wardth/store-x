import { NextResponse } from 'next/server';

import { AppError, isAppError } from '@/lib/errors';

export interface ApiErrorPayload {
  code: string;
  messageKey: string;
  details?: Record<string, string>;
  retryAfterSeconds?: number;
}

export type ApiResponse<T> = { ok: true; data: T } | { ok: false; error: ApiErrorPayload };

export function apiSuccess<T>(data: T, init?: ResponseInit): NextResponse {
  return NextResponse.json<ApiResponse<T>>({ ok: true, data }, { status: 200, ...init });
}

/** Extracts a retry delay from AppError details so clients can count down. */
function parseRetryAfter(error: AppError): number | undefined {
  const raw = error.details?.retryAfterSeconds;
  if (!raw) return undefined;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

export function apiFailure(error: unknown): NextResponse {
  if (isAppError(error)) {
    const retryAfterSeconds = parseRetryAfter(error);
    return NextResponse.json<ApiResponse<never>>(
      {
        ok: false,
        error: {
          code: error.code,
          messageKey: error.messageKey,
          details: error.details,
          ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
        },
      },
      { status: error.status, ...(retryAfterSeconds ? { headers: { 'Retry-After': String(retryAfterSeconds) } } : {}) },
    );
  }

  // Never leak internal error messages to the client.
  console.error('[api] unhandled error:', error instanceof Error ? error.message : 'unknown');
  return NextResponse.json<ApiResponse<never>>(
    { ok: false, error: { code: 'internal_error', messageKey: 'errors.generic' } },
    { status: 500 },
  );
}

export function rateLimitedFailure(retryAfterSeconds: number): NextResponse {
  const response = NextResponse.json<ApiResponse<never>>(
    {
      ok: false,
      error: { code: 'rate_limited', messageKey: 'errors.rateLimited', retryAfterSeconds },
    },
    { status: 429 },
  );
  response.headers.set('Retry-After', String(retryAfterSeconds));
  return response;
}

export async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new AppError('invalid_request');
  }
}

/** Builds a 400 error that points at a specific translation key. */
export function validationFailure(messageKey: string, details?: Record<string, string>): AppError {
  return new AppError('invalid_request', { messageKey, details });
}

import type { ApiErrorPayload, ApiResponse } from '@/lib/api-response';

export class ApiClientError extends Error {
  readonly payload: ApiErrorPayload;
  readonly status: number;

  constructor(payload: ApiErrorPayload, status: number) {
    super(payload.messageKey);
    this.name = 'ApiClientError';
    this.payload = payload;
    this.status = status;
  }

  get messageKey(): string {
    return this.payload.messageKey;
  }

  get retryAfterSeconds(): number | undefined {
    return this.payload.retryAfterSeconds;
  }
}

/** Same-origin fetch that unwraps the `{ ok, data | error }` envelope. */
async function requestApi<T>(input: string, init: RequestInit): Promise<T> {
  let response: Response;

  try {
    response = await fetch(input, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...init,
    });
  } catch {
    throw new ApiClientError({ code: 'network', messageKey: 'errors.network' }, 0);
  }

  let body: ApiResponse<T> | null = null;
  try {
    body = (await response.json()) as ApiResponse<T>;
  } catch {
    body = null;
  }

  if (!response.ok || !body || body.ok === false) {
    const payload =
      body && body.ok === false
        ? body.error
        : { code: 'internal_error', messageKey: 'errors.generic' };
    throw new ApiClientError(payload, response.status);
  }

  return body.data;
}

/** Same-origin JSON fetch. */
export function apiFetch<T>(input: string, init?: RequestInit): Promise<T> {
  return requestApi<T>(input, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
}

/**
 * Same-origin multipart fetch. The browser must add the multipart boundary,
 * so no Content-Type header is set here.
 */
export function apiFetchForm<T>(
  input: string,
  body: FormData,
  init?: Omit<RequestInit, 'body' | 'method'> & { method?: string },
): Promise<T> {
  return requestApi<T>(input, {
    ...init,
    method: init?.method ?? 'POST',
    body,
  });
}

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** Resolves a user-facing message for any thrown value using the i18n keys. */
export function resolveApiError(error: unknown, t: Translate): string {
  if (error instanceof ApiClientError) {
    const translated = t(error.messageKey, { defaultValue: '' });
    if (translated) return translated;
  }
  return t('errors.generic');
}

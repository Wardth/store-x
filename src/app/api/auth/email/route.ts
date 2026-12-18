import {
  apiFailure,
  apiSuccess,
  parseJsonBody,
  rateLimitedFailure,
  validationFailure,
} from '@/lib/api-response';
import { checkRateLimit } from '@/lib/rate-limit';
import { assertSameOrigin, getClientIp } from '@/lib/security';
import { setSessionCookie } from '@/lib/session';
import { requestEmailLoginSchema } from '@/lib/validation';
import { loginWithEmail } from '@/services/auth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Single-form auto register / auto login with name + email.
 * - Unknown email → registers a new `customer` with the submitted name
 *   (the name is mandatory only for this branch).
 * - Known email (customer or owner) → signs in with the stored profile and
 *   never overwrites its display name.
 * Email is trimmed/lowercased and treated as the unique identity. No
 * OTP/confirmation code is sent; the Supabase Auth account is created already
 * confirmed and a fresh server-side session cookie is set for both cases.
 * Rate limits apply per IP and per normalized email address.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);

    const ip = getClientIp(request);
    const limit = checkRateLimit(`email:login:${ip}`, 30, 10 * 60 * 1000);
    if (!limit.allowed) return rateLimitedFailure(limit.retryAfterSeconds);

    const parsed = requestEmailLoginSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw validationFailure(parsed.error.issues[0]?.message ?? 'errors.generic');
    }

    // Per-account limit: stops repeated attempts on one email from many IPs.
    const emailLimit = checkRateLimit(`email:login:account:${parsed.data.email}`, 10, 10 * 60 * 1000);
    if (!emailLimit.allowed) return rateLimitedFailure(emailLimit.retryAfterSeconds);

    const result = await loginWithEmail(parsed.data.fullName, parsed.data.email, {
      ip,
      userAgent: request.headers.get('user-agent') ?? undefined,
    });

    const response = apiSuccess({
      user: result.user,
      expiresInSeconds: result.maxAgeSeconds,
    });
    setSessionCookie(response, result.token, result.maxAgeSeconds);
    return response;
  } catch (error) {
    return apiFailure(error);
  }
}

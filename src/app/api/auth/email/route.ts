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
 * Registers a new buyer as a customer with name + email. Existing customer
 * emails are rejected (`email_in_use`); pre-seeded owner accounts may sign in.
 * No OTP/confirmation code is sent; the Supabase Auth account is created
 * already confirmed.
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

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
import { verifyOtpSchema } from '@/lib/validation';
import { verifyOtp } from '@/services/auth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Verifies an OTP and starts an HttpOnly cookie session. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);

    const ip = getClientIp(request);
    const limit = checkRateLimit(`otp:verify:${ip}`, 20, 10 * 60 * 1000);
    if (!limit.allowed) return rateLimitedFailure(limit.retryAfterSeconds);

    const parsed = verifyOtpSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw validationFailure(parsed.error.issues[0]?.message ?? 'errors.generic');
    }

    const result = await verifyOtp(parsed.data.phone, parsed.data.code, {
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

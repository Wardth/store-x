import {
  apiFailure,
  apiSuccess,
  parseJsonBody,
  rateLimitedFailure,
  validationFailure,
} from '@/lib/api-response';
import { checkRateLimit } from '@/lib/rate-limit';
import { assertSameOrigin, getClientIp } from '@/lib/security';
import { requestOtpSchema } from '@/lib/validation';
import { requestOtp } from '@/services/auth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Sends an OTP for the buyer's phone number. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);

    const ip = getClientIp(request);
    const limit = checkRateLimit(`otp:send:${ip}`, 12, 10 * 60 * 1000);
    if (!limit.allowed) return rateLimitedFailure(limit.retryAfterSeconds);

    const parsed = requestOtpSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw validationFailure(parsed.error.issues[0]?.message ?? 'errors.generic');
    }

    const result = await requestOtp(parsed.data.fullName, parsed.data.phone);
    return apiSuccess(result);
  } catch (error) {
    return apiFailure(error);
  }
}

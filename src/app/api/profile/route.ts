import { apiFailure, apiSuccess, parseJsonBody } from '@/lib/api-response';
import { AppError } from '@/lib/errors';
import { assertSameOrigin } from '@/lib/security';
import { requireSession } from '@/lib/session';
import { profileUpdateSchema } from '@/lib/validation';
import { getProfileStats, updateProfileName } from '@/services/profile.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Updates the buyer's display name. */
export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const session = await requireSession();

    const parsed = profileUpdateSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    const profile = await updateProfileName(session.user.id, parsed.data.fullName);
    return apiSuccess({ user: { ...session.user, fullName: profile.full_name } });
  } catch (error) {
    return apiFailure(error);
  }
}

/** Lightweight stats used by the account page. */
export async function GET() {
  try {
    const session = await requireSession();
    const stats = await getProfileStats(session.user.id);
    return apiSuccess(stats);
  } catch (error) {
    return apiFailure(error);
  }
}

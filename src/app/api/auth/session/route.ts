import { apiFailure, apiSuccess } from '@/lib/api-response';
import { AppError } from '@/lib/errors';
import { getSession, touchSession } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Session heartbeat: returns the buyer or null; extends the sliding session. */
export async function GET() {
  try {
    const session = await getSession();
    if (!session) return apiSuccess({ user: null });

    const refreshed = await touchSession(session.sessionId);
    if (!refreshed) throw new AppError('unauthorized');

    return apiSuccess({ user: session.user, expiresAt: refreshed });
  } catch (error) {
    return apiFailure(error);
  }
}

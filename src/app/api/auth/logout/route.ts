import { cookies } from 'next/headers';

import { apiFailure, apiSuccess } from '@/lib/api-response';
import { assertSameOrigin } from '@/lib/security';
import { SESSION_COOKIE_NAME, clearSessionCookie, revokeCurrentSession } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Revokes the current session and clears the cookie. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);

    const token = cookies().get(SESSION_COOKIE_NAME)?.value;
    if (token) await revokeCurrentSession(token);

    const response = apiSuccess({ success: true });
    clearSessionCookie(response);
    return response;
  } catch (error) {
    return apiFailure(error);
  }
}

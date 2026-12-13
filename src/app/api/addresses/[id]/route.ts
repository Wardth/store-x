import { apiFailure, apiSuccess, parseJsonBody } from '@/lib/api-response';
import { AppError } from '@/lib/errors';
import { assertSameOrigin } from '@/lib/security';
import { requireSession } from '@/lib/session';
import { addressUpdateSchema } from '@/lib/validation';
import { deleteAddress, setDefaultAddress, updateAddress } from '@/services/address.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Updates or sets an address as the default one. */
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    assertSameOrigin(request);
    const session = await requireSession();

    const parsed = addressUpdateSchema.safeParse({
      ...(await parseJsonBody(request) as Record<string, unknown>),
      id: params.id,
    });
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    const { id, isDefault, ...patch } = parsed.data;

    // "Set as default" is a dedicated path so the flag survives partial edits.
    if (isDefault === true) {
      await updateAddress(session.user.id, id, patch);
      await setDefaultAddress(session.user.id, id);
      return apiSuccess({ id });
    }

    const address = await updateAddress(session.user.id, id, patch);
    return apiSuccess(address);
  } catch (error) {
    return apiFailure(error);
  }
}

/** Deletes an address that is not referenced by an order. */
export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    assertSameOrigin(request);
    const session = await requireSession();
    await deleteAddress(session.user.id, params.id);
    return apiSuccess({ id: params.id });
  } catch (error) {
    return apiFailure(error);
  }
}

import { requireOwner } from '@/lib/admin';
import { apiFailure, apiSuccess, parseJsonBody } from '@/lib/api-response';
import { AppError } from '@/lib/errors';
import { assertSameOrigin } from '@/lib/security';
import {
  adminDeliverySettingsSchema,
  adminDeliverySlotCreateSchema,
  adminDeliverySlotDeleteSchema,
  adminDeliverySlotUpdateSchema,
} from '@/lib/validation';
import {
  createAdminDeliveryTimeSlot,
  deleteAdminDeliveryTimeSlot,
  listAdminDeliveryTimeSlots,
  updateAdminDeliverySettings,
  updateAdminDeliveryTimeSlot,
} from '@/services/admin.service';
import { getDeliverySettings } from '@/services/shipping.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Owner-only: current delivery switch and every time slot (including inactive). */
export async function GET() {
  try {
    await requireOwner();
    const [settings, slots] = await Promise.all([
      getDeliverySettings(),
      listAdminDeliveryTimeSlots(),
    ]);
    return apiSuccess({ settings, slots });
  } catch (error) {
    return apiFailure(error);
  }
}

/** Enable or disable delivery globally. */
export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    await requireOwner();

    const parsed = adminDeliverySettingsSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    const settings = await updateAdminDeliverySettings(parsed.data.isEnabled);
    return apiSuccess(settings);
  } catch (error) {
    return apiFailure(error);
  }
}

/** Add a daily delivery hour (HH:MM, store timezone). */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await requireOwner();

    const parsed = adminDeliverySlotCreateSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    const slot = await createAdminDeliveryTimeSlot(parsed.data.time);
    return apiSuccess(slot);
  } catch (error) {
    return apiFailure(error);
  }
}

/** Edit a slot's time and/or active flag. */
export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    await requireOwner();

    const parsed = adminDeliverySlotUpdateSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    const slot = await updateAdminDeliveryTimeSlot(parsed.data);
    return apiSuccess(slot);
  } catch (error) {
    return apiFailure(error);
  }
}

/** Remove a delivery hour. Existing orders keep their snapshot. */
export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    await requireOwner();

    const parsed = adminDeliverySlotDeleteSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    await deleteAdminDeliveryTimeSlot(parsed.data.slotId);
    return apiSuccess({ slotId: parsed.data.slotId });
  } catch (error) {
    return apiFailure(error);
  }
}

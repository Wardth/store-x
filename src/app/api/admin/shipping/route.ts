import { requireOwner } from '@/lib/admin';
import { apiFailure, apiSuccess, parseJsonBody } from '@/lib/api-response';
import { AppError } from '@/lib/errors';
import { assertSameOrigin } from '@/lib/security';
import {
  adminShippingVehicleCreateSchema,
  adminShippingVehicleUpdateSchema,
} from '@/lib/validation';
import {
  createAdminShippingVehicle,
  listAdminShippingVehicles,
  updateAdminShippingVehicle,
} from '@/services/admin.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Owner-only: all delivery vehicles, including inactive ones. */
export async function GET() {
  try {
    await requireOwner();
    const vehicles = await listAdminShippingVehicles();
    return apiSuccess({ vehicles });
  } catch (error) {
    return apiFailure(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await requireOwner();

    const parsed = adminShippingVehicleCreateSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    const vehicle = await createAdminShippingVehicle(parsed.data);
    return apiSuccess(vehicle);
  } catch (error) {
    return apiFailure(error);
  }
}

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    await requireOwner();

    const parsed = adminShippingVehicleUpdateSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new AppError('invalid_request', {
        messageKey: parsed.error.issues[0]?.message ?? 'errors.generic',
      });
    }

    const { vehicleId, ...patch } = parsed.data;
    const vehicle = await updateAdminShippingVehicle(vehicleId, patch);
    return apiSuccess(vehicle);
  } catch (error) {
    return apiFailure(error);
  }
}

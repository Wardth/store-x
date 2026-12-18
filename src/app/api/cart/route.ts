import { apiFailure, apiSuccess, parseJsonBody } from '@/lib/api-response';
import { AppError } from '@/lib/errors';
import { assertSameOrigin } from '@/lib/security';
import { requireSession } from '@/lib/session';
import {
  cartItemRemoveSchema,
  cartItemSchema,
  cartItemUpdateSchema,
} from '@/lib/validation';
import {
  addCartItem,
  clearCart,
  getCart,
  removeCartItem,
  updateCartItem,
} from '@/services/cart.service';
import type { Cart } from '@/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function firstIssue(error: { issues: { message: string }[] }): AppError {
  return new AppError('invalid_request', {
    messageKey: error.issues[0]?.message ?? 'errors.generic',
  });
}

/** Returns the authenticated buyer's cart. */
export async function GET() {
  try {
    const session = await requireSession();
    const cart = await getCart(session.user.id);
    return apiSuccess<Cart>(cart);
  } catch (error) {
    return apiFailure(error);
  }
}

/** Adds a product to the cart. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const session = await requireSession();

    const parsed = cartItemSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) throw firstIssue(parsed.error);

    const cart = await addCartItem(
      session.user.id,
      parsed.data.productId,
      parsed.data.quantity,
      parsed.data.variantId ?? null,
    );
    return apiSuccess<Cart>(cart);
  } catch (error) {
    return apiFailure(error);
  }
}

/** Updates the quantity of an existing cart line. */
export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const session = await requireSession();

    const parsed = cartItemUpdateSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) throw firstIssue(parsed.error);

    const cart = await updateCartItem(session.user.id, parsed.data.itemId, parsed.data.quantity);
    return apiSuccess<Cart>(cart);
  } catch (error) {
    return apiFailure(error);
  }
}

/** Removes a cart line, or empties the cart when `all` is requested. */
export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const session = await requireSession();

    const body = await parseJsonBody(request);

    if (body && typeof body === 'object' && 'all' in body && (body as { all?: unknown }).all) {
      const cart = await clearCart(session.user.id);
      return apiSuccess<Cart>(cart);
    }

    const parsed = cartItemRemoveSchema.safeParse(body);
    if (!parsed.success) throw firstIssue(parsed.error);

    const cart = await removeCartItem(session.user.id, parsed.data.itemId);
    return apiSuccess<Cart>(cart);
  } catch (error) {
    return apiFailure(error);
  }
}

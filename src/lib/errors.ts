export type AppErrorCode =
  | 'invalid_request'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'rate_limited'
  | 'insufficient_stock'
  | 'out_of_stock'
  | 'cart_item_not_found'
  | 'empty_cart'
  | 'address_not_found'
  | 'product_not_found'
  | 'order_not_found'
  | 'promo_invalid'
  | 'invalid_otp'
  | 'otp_expired'
  | 'otp_attempts'
  | 'checkout_failed'
  | 'payment_failed'
  | 'already_paid'
  | 'email_in_use'
  | 'server_config'
  | 'conflict';

const STATUS_BY_CODE: Record<AppErrorCode, number> = {
  invalid_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  rate_limited: 429,
  insufficient_stock: 409,
  out_of_stock: 409,
  cart_item_not_found: 404,
  empty_cart: 400,
  address_not_found: 400,
  product_not_found: 404,
  order_not_found: 404,
  promo_invalid: 400,
  invalid_otp: 400,
  otp_expired: 400,
  otp_attempts: 429,
  checkout_failed: 500,
  payment_failed: 502,
  already_paid: 409,
  email_in_use: 409,
  server_config: 500,
  conflict: 409,
};

/** Maps a machine code to a translation key under `errors.*`. */
const MESSAGE_KEY_BY_CODE: Record<AppErrorCode, string> = {
  invalid_request: 'errors.invalidRequest',
  unauthorized: 'errors.unauthorized',
  forbidden: 'errors.forbidden',
  not_found: 'errors.notFound',
  rate_limited: 'errors.rateLimited',
  insufficient_stock: 'errors.insufficientStock',
  out_of_stock: 'errors.insufficientStock',
  cart_item_not_found: 'errors.notFound',
  empty_cart: 'errors.emptyCart',
  address_not_found: 'errors.addressNotFound',
  product_not_found: 'errors.productNotFound',
  order_not_found: 'errors.orderNotFound',
  promo_invalid: 'errors.promoInvalid',
  invalid_otp: 'errors.invalidOtp',
  otp_expired: 'errors.otpExpired',
  otp_attempts: 'errors.otpAttempts',
  checkout_failed: 'errors.checkoutFailed',
  payment_failed: 'errors.paymentFailed',
  already_paid: 'errors.alreadyPaid',
  email_in_use: 'errors.emailInUse',
  server_config: 'errors.serverConfig',
  conflict: 'errors.generic',
};

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly status: number;
  readonly messageKey: string;
  readonly details?: Record<string, string>;

  constructor(
    code: AppErrorCode,
    options?: { message?: string; messageKey?: string; details?: Record<string, string> },
  ) {
    super(options?.message ?? code);
    this.name = 'AppError';
    this.code = code;
    this.status = STATUS_BY_CODE[code];
    this.messageKey = options?.messageKey ?? MESSAGE_KEY_BY_CODE[code];
    this.details = options?.details;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

/** Converts unknown thrown values into a safe, user-facing error payload. */
export function toAppError(error: unknown): AppError {
  if (isAppError(error)) return error;
  if (error instanceof Error) {
    // Supabase/Postgres errors are logged server-side but never forwarded raw.
    return new AppError('checkout_failed', { message: error.message });
  }
  return new AppError('checkout_failed');
}

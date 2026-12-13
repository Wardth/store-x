const INDONESIAN_MOBILE_PATTERN = /^628[0-9]{7,12}$/;

/** Canonical form buyers type: `08` followed by 8-11 digits. */
export const LOCAL_MOBILE_PATTERN = /^08[1-9][0-9]{6,11}$/;

/** Longest number accepted by `LOCAL_MOBILE_PATTERN`: `08` + `[1-9]` + 11 digits. */
export const LOCAL_MOBILE_MAX_LENGTH = 14;

/** Strips spaces, dashes, dots, parentheses and a leading `+`. */
export function extractDigits(input: string): string {
  return input.replace(/[^\d]/g, '');
}

/** Rewrites a `62`/`+62`/`8` prefix to `0` without truncating the digits. */
function toLocalDigits(input: string): string {
  const digits = extractDigits(input);
  if (digits.startsWith('62')) return `0${digits.slice(2)}`;
  if (digits.startsWith('8')) return `0${digits}`;
  return digits;
}

/**
 * Keeps phone input in the canonical `08xxxxxxxxxx` shape while the buyer types.
 *
 * Only digits survive, a `62`/`+62`/`8` prefix is rewritten to `0`, and the value
 * is capped at `LOCAL_MOBILE_MAX_LENGTH` characters. Never returns a `+62`
 * prefixed value, so the field always looks the same whether the buyer types or
 * pastes a number.
 */
export function formatPhoneInput(input: string): string {
  return toLocalDigits(input).slice(0, LOCAL_MOBILE_MAX_LENGTH);
}

/**
 * Whether the (free-form) input resolves to a valid local mobile number.
 * Validates the full digit sequence (not the capped input value) so the cap can
 * never turn an over-long number into a "valid" one.
 */
export function isValidLocalPhone(input: string): boolean {
  return LOCAL_MOBILE_PATTERN.test(toLocalDigits(input));
}

/**
 * Normalises an Indonesian mobile number to the `628xxxxxxxxx` form.
 * Accepts 08xx, 8xx, 628xx and +62 8xx inputs.
 * Returns null when the number is not a valid Indonesian mobile number.
 */
export function normalizePhone(input: string): string | null {
  let digits = extractDigits(input);
  if (!digits) return null;

  if (digits.startsWith('62')) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  if (!digits.startsWith('8')) return null;

  const normalized = `62${digits}`;
  if (!INDONESIAN_MOBILE_PATTERN.test(normalized)) return null;
  return normalized;
}

export function isValidIndonesianPhone(input: string): boolean {
  return normalizePhone(input) !== null;
}

/** Human readable format: +62 812-3456-7890 */
export function formatPhoneDisplay(phone: string): string {
  const normalized = normalizePhone(phone);
  if (!normalized) return phone;
  const national = normalized.slice(2); // 81234567890
  const area = national.slice(0, 3);
  const middle = national.slice(3, 7);
  const last = national.slice(7);
  return `+62 ${area}-${middle}${last ? `-${last}` : ''}`;
}

/** Masks the middle digits for confirmation screens and logs. */
export function maskPhone(phone: string): string {
  const normalized = normalizePhone(phone);
  if (!normalized) return '••••';
  return `${normalized.slice(0, 5)}••••${normalized.slice(-3)}`;
}

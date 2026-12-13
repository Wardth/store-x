import type { AppLanguage } from '@/i18n/config';
import { localizedName } from '@/lib/localize';
import { formatCurrency } from '@/lib/utils';

/**
 * Single accessor for bilingual catalog columns.
 * Delegates to the shared `localize` helpers so null-safe fallbacks stay identical.
 */
export function localized(
  language: AppLanguage,
  primaryText: string | null | undefined,
  secondaryText: string | null | undefined,
): string {
  return localizedName(language, primaryText ?? '', secondaryText ?? '');
}

/** Currency formatter bound to the active language. */
export function money(language: AppLanguage, value: number): string {
  return formatCurrency(value, language);
}

import { normalizeLanguage, type AppLanguage } from '@/i18n/resources';

export function localizedName(
  language: AppLanguage | string,
  nameId: string,
  nameEn: string,
): string {
  return normalizeLanguage(language) === 'en-US' ? nameEn || nameId : nameId || nameEn;
}

export function localizedDescription(
  language: AppLanguage | string,
  descriptionId: string | null,
  descriptionEn: string | null,
): string {
  if (normalizeLanguage(language) === 'en-US') {
    return descriptionEn ?? descriptionId ?? '';
  }
  return descriptionId ?? descriptionEn ?? '';
}

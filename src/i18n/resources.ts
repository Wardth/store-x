import enUS from '@/locales/en-US.json';
import idID from '@/locales/id-ID.json';

/**
 * Server-safe i18n constants.
 *
 * This module must stay free of `react-i18next` imports: server components and
 * route handlers import it, and `initReactI18next` calls `createContext()`,
 * which is unavailable in the React Server Components runtime.
 * Browser-side initialisation lives in `@/i18n/config`.
 */
export const SUPPORTED_LANGUAGES = ['id-ID', 'en-US'] as const;
export type AppLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export const DEFAULT_LANGUAGE: AppLanguage = 'id-ID';
export const LANGUAGE_COOKIE_NAME = 'bj_lang';
export const LANGUAGE_STORAGE_KEY = 'bj_lang';
export const LANGUAGE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export const resources = {
  'id-ID': { translation: idID },
  'en-US': { translation: enUS },
} as const;

export function normalizeLanguage(value: string | null | undefined): AppLanguage {
  if (!value) return DEFAULT_LANGUAGE;
  const normalized = value.trim().toLowerCase();
  if (normalized.startsWith('en')) return 'en-US';
  if (normalized.startsWith('id')) return 'id-ID';
  return DEFAULT_LANGUAGE;
}

export function isAppLanguage(value: string | null | undefined): value is AppLanguage {
  return value === 'id-ID' || value === 'en-US';
}

export function getDirection(_language: AppLanguage): 'ltr' {
  // Both supported languages are left-to-right. Kept as a helper so an RTL locale
  // can be added later without touching the layout components.
  return 'ltr';
}

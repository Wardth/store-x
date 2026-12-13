import i18n, { type i18n as I18nInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';

import {
  DEFAULT_LANGUAGE,
  LANGUAGE_COOKIE_MAX_AGE,
  LANGUAGE_COOKIE_NAME,
  LANGUAGE_STORAGE_KEY,
  normalizeLanguage,
  resources,
  SUPPORTED_LANGUAGES,
} from '@/i18n/resources';
import type { AppLanguage } from '@/i18n/resources';

export {
  DEFAULT_LANGUAGE,
  getDirection,
  isAppLanguage,
  LANGUAGE_COOKIE_MAX_AGE,
  LANGUAGE_COOKIE_NAME,
  LANGUAGE_STORAGE_KEY,
  normalizeLanguage,
  resources,
  SUPPORTED_LANGUAGES,
} from '@/i18n/resources';
export type { AppLanguage } from '@/i18n/resources';

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources,
    lng: DEFAULT_LANGUAGE,
    fallbackLng: DEFAULT_LANGUAGE,
    supportedLngs: [...SUPPORTED_LANGUAGES],
    defaultNS: 'translation',
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
    returnNull: false,
  });
}

export function setLanguage(language: AppLanguage): void {
  void i18n.changeLanguage(language);
  if (typeof document !== 'undefined') {
    document.cookie = `${LANGUAGE_COOKIE_NAME}=${language}; path=/; max-age=${LANGUAGE_COOKIE_MAX_AGE}; samesite=lax`;
    document.documentElement.lang = language;
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    } catch {
      // Storage can be disabled by the browser; the cookie is the source of truth.
    }
  }
}

export function getActiveLanguage(instance: I18nInstance = i18n): AppLanguage {
  return normalizeLanguage(instance.resolvedLanguage ?? instance.language);
}

export default i18n;

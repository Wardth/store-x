'use client';

import { I18nextProvider } from 'react-i18next';
import { useEffect, type ReactNode } from 'react';

import i18n, { LANGUAGE_STORAGE_KEY, normalizeLanguage, type AppLanguage } from './config';

interface I18nProviderProps {
  /** Language resolved on the server from the preference cookie. */
  initialLanguage: AppLanguage;
  children: ReactNode;
}

/**
 * Applies the persisted language after hydration.
 * The first client render intentionally uses the server language (default locale)
 * so React hydration stays deterministic; the cookie preference is applied in an
 * effect and re-renders translations without remounting the tree.
 */
export function I18nProvider({ initialLanguage, children }: I18nProviderProps) {
  useEffect(() => {
    let preferred: string | null = null;
    try {
      preferred = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    } catch {
      preferred = null;
    }
    const language = normalizeLanguage(preferred ?? initialLanguage);

    if (i18n.resolvedLanguage !== language) {
      void i18n.changeLanguage(language);
    }
    document.documentElement.lang = language;
    document.documentElement.dir = 'ltr';
  }, [initialLanguage]);

  return <I18nextProvider i18n={i18n}>{children}</I18nextProvider>;
}

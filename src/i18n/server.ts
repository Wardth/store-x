import { createInstance, type Resource, type TFunction } from 'i18next';

import {
  DEFAULT_LANGUAGE,
  normalizeLanguage,
  resources,
  type AppLanguage,
} from '@/i18n/resources';

const translators = new Map<AppLanguage, TFunction>();

/**
 * Server-side translator bound to a specific language.
 *
 * A dedicated i18next instance per language is created once and reused; the
 * resources are static, so sharing is safe across concurrent requests.
 */
export function getServerT(language?: string | null): TFunction {
  const resolved = normalizeLanguage(language);
  const cached = translators.get(resolved);
  if (cached) return cached;

  const instance = createInstance();
  void instance.init({
    resources: resources as unknown as Resource,
    lng: resolved,
    fallbackLng: DEFAULT_LANGUAGE,
    supportedLngs: ['id-ID', 'en-US'],
    defaultNS: 'translation',
    interpolation: { escapeValue: false },
    initImmediate: false,
    returnNull: false,
  });

  const translator = instance.getFixedT(resolved);
  translators.set(resolved, translator);
  return translator;
}

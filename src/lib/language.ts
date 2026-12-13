import { cookies } from 'next/headers';

import {
  DEFAULT_LANGUAGE,
  LANGUAGE_COOKIE_NAME,
  normalizeLanguage,
  type AppLanguage,
} from '@/i18n/resources';

/** Reads the buyer's language preference cookie (server components only). */
export function getRequestLanguage(): AppLanguage {
  try {
    return normalizeLanguage(cookies().get(LANGUAGE_COOKIE_NAME)?.value ?? DEFAULT_LANGUAGE);
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

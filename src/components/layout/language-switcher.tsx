'use client';

import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';

import { Select } from '@/components/ui/input';
import {
  SUPPORTED_LANGUAGES,
  getActiveLanguage,
  setLanguage,
  type AppLanguage,
} from '@/i18n/config';

export function LanguageSwitcher({ className }: { className?: string }) {
  const router = useRouter();
  const { i18n, t } = useTranslation();
  const active = getActiveLanguage(i18n);

  function handleChange(event: React.ChangeEvent<HTMLSelectElement>) {
    const next = event.target.value as AppLanguage;
    if (next === active) return;
    setLanguage(next);
    // Re-render server components with the new language cookie.
    router.refresh();
  }

  return (
    <label className={className}>
      <span className="sr-only">{t('nav.language')}</span>
      <Select
        value={active}
        onChange={handleChange}
        className="h-9 w-auto min-w-[7.5rem] cursor-pointer text-xs"
        aria-label={t('nav.language')}
      >
        {SUPPORTED_LANGUAGES.map((language) => (
          <option key={language} value={language}>
            {language === 'id-ID' ? t('nav.languageId') : t('nav.languageEn')}
          </option>
        ))}
      </Select>
    </label>
  );
}

'use client';

import type { ReactNode } from 'react';
import { Toaster } from 'sonner';

import { SessionProvider } from '@/components/auth/session-provider';
import type { AppLanguage } from '@/i18n/config';
import { I18nProvider } from '@/i18n/I18nProvider';
import type { SessionUser } from '@/types';

export function Providers({
  language,
  initialUser,
  children,
}: {
  language: AppLanguage;
  initialUser: SessionUser | null;
  children: ReactNode;
}) {
  return (
    <I18nProvider initialLanguage={language}>
      <SessionProvider initialUser={initialUser}>
        {children}
        <Toaster
          position="top-center"
          richColors
          closeButton
          toastOptions={{ duration: 3800 }}
        />
      </SessionProvider>
    </I18nProvider>
  );
}

'use client';

import { Lock } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useSession } from '@/components/auth/session-provider';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';

export function LoginRequired({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  const { t } = useTranslation();
  const { openLogin } = useSession();

  return (
    <EmptyState
      icon={<Lock className="h-8 w-8" aria-hidden="true" />}
      title={title}
      description={description}
      action={<Button onClick={openLogin}>{t('auth.loginButton')}</Button>}
    />
  );
}

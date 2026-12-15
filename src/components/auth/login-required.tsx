'use client';

import { Lock } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { useSession } from '@/components/auth/session-provider';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';

export function LoginRequired({
  title,
  description,
  autoOpen = false,
}: {
  title: string;
  description?: string;
  /** Opens the login dialog once when the gate mounts (used by the cart page). */
  autoOpen?: boolean;
}) {
  const { t } = useTranslation();
  const { user, loginOpen, openLogin } = useSession();
  const promptedRef = useRef(false);

  useEffect(() => {
    if (!autoOpen || user || promptedRef.current) return;
    promptedRef.current = true;
    if (!loginOpen) openLogin();
  }, [autoOpen, loginOpen, openLogin, user]);

  return (
    <EmptyState
      icon={<Lock className="h-8 w-8" aria-hidden="true" />}
      title={title}
      description={description}
      action={<Button onClick={openLogin}>{t('auth.loginButton')}</Button>}
    />
  );
}

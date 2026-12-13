import type { Metadata } from 'next';
import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';

import { AdminNav } from '@/components/admin/admin-nav';
import { LoginRequired } from '@/components/auth/login-required';
import { PageHeader } from '@/components/common/page-header';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { getServerT } from '@/i18n/server';
import { isOwner } from '@/lib/admin';
import { getRequestLanguage } from '@/lib/language';
import { getSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Kelola Toko',
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const language = getRequestLanguage();
  const t = getServerT(language);
  const session = await getSession();

  if (!session) {
    return (
      <div className="container space-y-8 py-10">
        <PageHeader title={t('admin.title')} description={t('admin.subtitle')} />
        <LoginRequired title={t('auth.loginRequiredTitle')} description={t('admin.loginHint')} />
      </div>
    );
  }

  if (!isOwner(session.user)) {
    return (
      <div className="container space-y-8 py-10">
        <PageHeader title={t('admin.title')} description={t('admin.subtitle')} />
        <EmptyState
          icon={<ShieldAlert className="h-8 w-8" aria-hidden="true" />}
          title={t('admin.forbiddenTitle')}
          description={t('admin.forbiddenDesc')}
          action={
            <Button asChild variant="outline">
              <Link href="/">{t('nav.home')}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="container space-y-6 py-10">
      <PageHeader
        eyebrow={t('admin.eyebrow')}
        title={t('admin.title')}
        description={t('admin.subtitle')}
      />
      <AdminNav />
      {children}
    </div>
  );
}

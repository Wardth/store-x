import type { Metadata } from 'next';

import { LoginRequired } from '@/components/auth/login-required';
import { PageHeader } from '@/components/common/page-header';
import { ProfileForm } from '@/components/profile/profile-form';
import { getServerT } from '@/i18n/server';
import { getRequestLanguage } from '@/lib/language';
import { getSession } from '@/lib/session';
import { formatDate } from '@/lib/utils';
import { getProfile, getProfileStats } from '@/services/profile.service';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Profil Saya',
  robots: { index: false, follow: false },
};

export default async function ProfilePage() {
  const language = getRequestLanguage();
  const t = getServerT(language);
  const session = await getSession();

  if (!session) {
    return (
      <div className="container space-y-8 py-10">
        <PageHeader title={t('profile.title')} description={t('profile.subtitle')} />
        <LoginRequired title={t('auth.loginRequiredTitle')} description={t('auth.loginRequiredDesc')} />
      </div>
    );
  }

  const [profile, stats] = await Promise.all([
    getProfile(session.user.id),
    getProfileStats(session.user.id),
  ]);

  return (
    <div className="container space-y-8 py-10">
      <PageHeader title={t('profile.title')} description={t('profile.subtitle')} />
      <ProfileForm
        user={{ ...session.user, fullName: profile?.full_name ?? session.user.fullName }}
        language={language}
        memberSince={formatDate(profile?.created_at ?? new Date().toISOString(), language)}
        stats={stats}
      />
    </div>
  );
}

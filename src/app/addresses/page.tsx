import type { Metadata } from 'next';

import { AddressManager } from '@/components/addresses/address-manager';
import { LoginRequired } from '@/components/auth/login-required';
import { PageHeader } from '@/components/common/page-header';
import { getServerT } from '@/i18n/server';
import { getRequestLanguage } from '@/lib/language';
import { getSession } from '@/lib/session';
import { listAddresses } from '@/services/address.service';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Alamat Pengiriman',
  robots: { index: false, follow: false },
};

export default async function AddressesPage() {
  const language = getRequestLanguage();
  const t = getServerT(language);
  const session = await getSession();

  if (!session) {
    return (
      <div className="container space-y-8 py-10">
        <PageHeader title={t('address.title')} description={t('address.subtitle')} />
        <LoginRequired title={t('auth.loginRequiredTitle')} description={t('auth.loginRequiredDesc')} />
      </div>
    );
  }

  const addresses = await listAddresses(session.user.id);

  return (
    <div className="container space-y-8 py-10">
      <PageHeader title={t('address.title')} description={t('address.subtitle')} />
      <AddressManager addresses={addresses} />
    </div>
  );
}

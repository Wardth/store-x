import type { Metadata } from 'next';
import Link from 'next/link';

import { PageHeader } from '@/components/common/page-header';
import { PromoCard } from '@/components/promo/promo-card';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { storeConfig } from '@/config/store-config';
import { getServerT } from '@/i18n/server';
import { getRequestLanguage } from '@/lib/language';
import { getActivePromos } from '@/services/promo.service';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Promo Aktif',
  description: `Kumpulan kode promo ${storeConfig.name} yang sedang berlaku.`,
};

export default async function PromosPage() {
  const language = getRequestLanguage();
  const t = getServerT(language);
  const promos = await getActivePromos(24);

  return (
    <div className="container space-y-8 py-10">
      <PageHeader title={t('promo.pageTitle')} description={t('promo.pageSubtitle')} />

      {promos.length === 0 ? (
        <EmptyState
          title={t('promo.empty')}
          description={t('promo.emptyDesc')}
          action={
            <Button asChild>
              <Link href="/products">{t('cart.browse')}</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {promos.map((promo) => (
            <PromoCard key={promo.id} promo={promo} language={language} />
          ))}
        </div>
      )}
    </div>
  );
}

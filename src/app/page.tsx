import { ArrowRight, Package, ShieldCheck, Sparkles, Timer, Truck } from 'lucide-react';
import Link from 'next/link';

import { ProductGrid } from '@/components/catalog/product-grid';
import { PromoCard } from '@/components/promo/promo-card';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { storeConfig } from '@/config/store-config';
import { getServerT } from '@/i18n/server';
import { getRequestLanguage } from '@/lib/language';
import { localized } from '@/lib/localized';
import { getBestSellers, getCategories, getNewestProducts } from '@/services/catalog.service';
import { getActivePromos } from '@/services/promo.service';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const language = getRequestLanguage();
  const t = getServerT(language);

  const [categories, bestSellers, newest, promos] = await Promise.all([
    getCategories(),
    getBestSellers(8),
    getNewestProducts(4),
    getActivePromos(3),
  ]);

  const features = [
    { icon: ShieldCheck, title: t('home.featureQualityTitle'), desc: t('home.featureQualityDesc') },
    { icon: Sparkles, title: t('home.featurePriceTitle'), desc: t('home.featurePriceDesc') },
    { icon: Truck, title: t('home.featureDeliveryTitle'), desc: t('home.featureDeliveryDesc') },
    { icon: Timer, title: t('home.featureSupportTitle'), desc: t('home.featureSupportDesc') },
  ];

  return (
    <>
      <section className="border-b border-border bg-gradient-to-b from-primary/10 via-background to-background">
        <div className="container flex flex-col gap-8 py-16 lg:flex-row lg:items-center lg:gap-16 lg:py-24">
          <div className="max-w-xl animate-fade-in-up space-y-6">
            <span className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {t('home.heroBadge')}
            </span>
            <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
              {t('home.heroTitle')}{' '}
              <span className="text-primary">{t('home.heroTitleAccent')}</span>
            </h1>
            <p className="text-base text-muted-foreground sm:text-lg">{t('home.heroSubtitle')}</p>
            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/products">
                  {t('home.heroPrimaryCta')}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/promos">{t('home.heroSecondaryCta')}</Link>
              </Button>
            </div>
            <dl className="grid grid-cols-3 gap-4 border-t border-border pt-6">
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                  {t('home.heroStatProducts')}
                </dt>
                <dd className="text-xl font-semibold">{bestSellers.length > 0 ? '250+' : '—'}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                  {t('home.heroStatCustomers')}
                </dt>
                <dd className="text-xl font-semibold">1.2k+</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                  {t('home.heroStatDelivery')}
                </dt>
                <dd className="text-xl font-semibold">24 jam</dd>
              </div>
            </dl>
          </div>

          <div className="grid flex-1 gap-3 sm:grid-cols-2">
            {categories.slice(0, 4).map((category) => (
              <Link
                key={category.id}
                href={`/products?category=${category.slug}`}
                className="surface-card flex flex-col gap-2 p-5 transition-shadow hover:shadow-lift"
              >
                <span className="grid h-10 w-10 place-items-center rounded-md bg-primary/10 text-lg">
                  {category.icon ?? <Package className="h-5 w-5 text-primary" aria-hidden="true" />}
                </span>
                <span className="text-sm font-semibold">
                  {localized(language, category.name_id, category.name_en)}
                </span>
                <span className="line-clamp-2 text-xs text-muted-foreground">
                  {localized(language, category.description_id, category.description_en) ||
                    t('home.categoriesSubtitle')}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="container space-y-6 py-14">
        <div className="max-w-2xl space-y-1.5">
          <h2 className="text-2xl font-semibold tracking-tight">{t('home.categoriesTitle')}</h2>
          <p className="text-sm text-muted-foreground">{t('home.categoriesSubtitle')}</p>
        </div>
        {categories.length === 0 ? (
          <EmptyState
            title={t('common.configurationRequired')}
            description={t('common.configurationRequiredDesc')}
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {categories.map((category) => (
              <Link
                key={category.id}
                href={`/products?category=${category.slug}`}
                className="flex flex-col items-center gap-2 rounded-lg border border-border bg-card px-3 py-5 text-center transition-colors hover:border-primary/40 hover:bg-primary/5"
              >
                <span className="grid h-11 w-11 place-items-center rounded-full bg-primary/10 text-lg">
                  {category.icon ?? <Package className="h-5 w-5 text-primary" aria-hidden="true" />}
                </span>
                <span className="text-xs font-medium leading-tight">
                  {localized(language, category.name_id, category.name_en)}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {bestSellers.length > 0 ? (
        <section className="bg-muted/40 py-14">
          <div className="container space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="space-y-1.5">
                <h2 className="text-2xl font-semibold tracking-tight">
                  {t('home.bestSellersTitle')}
                </h2>
                <p className="text-sm text-muted-foreground">{t('home.bestSellersSubtitle')}</p>
              </div>
              <Button asChild variant="ghost">
                <Link href="/products?sort=popular">
                  {t('common.viewAll')}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>
            <ProductGrid products={bestSellers} language={language} />
          </div>
        </section>
      ) : null}

      <section className="container space-y-6 py-14">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1.5">
            <h2 className="text-2xl font-semibold tracking-tight">{t('home.promosTitle')}</h2>
            <p className="text-sm text-muted-foreground">{t('home.promosSubtitle')}</p>
          </div>
          <Button asChild variant="ghost">
            <Link href="/promos">
              {t('common.viewAll')}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
        {promos.length === 0 ? (
          <EmptyState title={t('home.promoEmpty')} description={t('home.promoEmptyDesc')} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {promos.map((promo) => (
              <PromoCard key={promo.id} promo={promo} language={language} />
            ))}
          </div>
        )}
      </section>

      {newest.length > 0 ? (
        <section className="container space-y-6 pb-14">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="space-y-1.5">
              <h2 className="text-2xl font-semibold tracking-tight">{t('home.newestTitle')}</h2>
              <p className="text-sm text-muted-foreground">{t('home.newestSubtitle')}</p>
            </div>
            <Button asChild variant="ghost">
              <Link href="/products">
                {t('common.viewAll')}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
          <ProductGrid products={newest} language={language} />
        </section>
      ) : null}

      <section className="border-y border-border bg-muted/40 py-14">
        <div className="container space-y-8">
          <div className="max-w-2xl space-y-1.5">
            <h2 className="text-2xl font-semibold tracking-tight">
              {t('home.storeInfoTitle', { store: storeConfig.name })}
            </h2>
            <p className="text-sm text-muted-foreground">{t('home.storeInfoSubtitle')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((feature) => (
              <div key={feature.title} className="surface-card space-y-2 p-5">
                <span className="grid h-10 w-10 place-items-center rounded-md bg-primary/10 text-primary">
                  <feature.icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="text-sm font-semibold">{feature.title}</h3>
                <p className="text-sm text-muted-foreground">{feature.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="container py-14">
        <div className="flex flex-col items-start justify-between gap-6 rounded-xl border border-primary/20 bg-primary/10 px-6 py-10 sm:flex-row sm:items-center">
          <div className="max-w-xl space-y-1.5">
            <h2 className="text-2xl font-semibold tracking-tight">{t('home.ctaTitle')}</h2>
            <p className="text-sm text-muted-foreground">{t('home.ctaSubtitle')}</p>
            <p className="text-xs text-muted-foreground">
              {t('home.visitTitle')} · {storeConfig.openingHours}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/products">{t('home.ctaButton')}</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <a
                href={`https://wa.me/${storeConfig.whatsapp}`}
                target="_blank"
                rel="noreferrer noopener"
              >
                {t('home.contactWhatsapp')}
              </a>
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}

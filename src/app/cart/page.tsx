import type { Metadata } from 'next';
import Link from 'next/link';

import { LoginRequired } from '@/components/auth/login-required';
import { CartLine } from '@/components/cart/cart-line';
import { ClearCartButton } from '@/components/cart/clear-cart-button';
import { PageHeader } from '@/components/common/page-header';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { storeConfig } from '@/config/store-config';
import { getServerT } from '@/i18n/server';
import { getRequestLanguage } from '@/lib/language';
import { money } from '@/lib/localized';
import { getSession } from '@/lib/session';
import { getCart } from '@/services/cart.service';
import { listActiveShippingVehicles } from '@/services/shipping.service';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Keranjang Belanja',
  robots: { index: false, follow: false },
};

export default async function CartPage() {
  const language = getRequestLanguage();
  const t = getServerT(language);
  const session = await getSession();

  if (!session) {
    return (
      <div className="container space-y-8 py-10">
        <PageHeader title={t('cart.title')} description={t('cart.subtitle')} eyebrow={t('cart.title')} />
        <LoginRequired
          title={t('auth.loginRequiredTitle')}
          description={t('cart.loginRequired')}
          autoOpen
        />
      </div>
    );
  }

  const [cart, shippingVehicles] = await Promise.all([
    getCart(session.user.id),
    listActiveShippingVehicles(),
  ]);
  const freeShipping = cart.subtotal >= storeConfig.shipping.freeShippingMin;
  const defaultShippingFee = shippingVehicles[0]?.fee ?? 0;
  const shipping = cart.items.length === 0 || freeShipping ? 0 : defaultShippingFee;

  return (
    <div className="container space-y-8 py-10">
      <PageHeader
        title={t('cart.title')}
        description={t('cart.subtitle')}
        eyebrow={t('cart.title')}
        action={
          cart.items.length > 0 ? (
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">
                {t('cart.itemCount', { count: cart.itemCount })}
              </span>
              <ClearCartButton />
            </div>
          ) : null
        }
      />

      {cart.items.length === 0 ? (
        <EmptyState
          title={t('cart.empty')}
          description={t('cart.emptyDesc')}
          action={
            <Button asChild>
              <Link href="/products">{t('cart.browse')}</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
          <section className="surface-card px-4 py-2 sm:px-6">
            <ul className="divide-y divide-border">
              {cart.items.map((item) => (
                <CartLine key={item.id} item={item} language={language} />
              ))}
            </ul>
          </section>

          <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
            <div className="surface-card space-y-3 p-5">
              <h2 className="text-base font-semibold">{t('cart.summary')}</h2>

              <dl className="space-y-2 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">{t('common.subtotal')}</dt>
                  <dd className="font-medium">{money(language, cart.subtotal)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">{t('common.shipping')}</dt>
                  <dd className="font-medium">
                    {freeShipping ? t('common.free') : money(language, shipping)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-border pt-2 text-base">
                  <dt className="font-semibold">{t('common.total')}</dt>
                  <dd className="font-semibold text-primary">
                    {money(language, cart.subtotal + shipping)}
                  </dd>
                </div>
              </dl>

              <p className="text-xs text-muted-foreground">{t('cart.estimatedShipping')}</p>

              <Button asChild size="lg" className="w-full">
                <Link href="/checkout">{t('cart.checkout')}</Link>
              </Button>
              <Button asChild variant="ghost" className="w-full">
                <Link href="/products">{t('common.continueShopping')}</Link>
              </Button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

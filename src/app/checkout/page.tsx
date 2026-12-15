import type { Metadata } from 'next';
import Link from 'next/link';

import { LoginRequired } from '@/components/auth/login-required';
import { CheckoutForm } from '@/components/checkout/checkout-form';
import { PageHeader } from '@/components/common/page-header';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { getServerT } from '@/i18n/server';
import { getRequestLanguage } from '@/lib/language';
import { getSession } from '@/lib/session';
import { listAddresses } from '@/services/address.service';
import { getCart } from '@/services/cart.service';
import { quoteCart } from '@/services/promo.service';
import {
  getDeliverySettings,
  listActiveDeliveryTimeSlots,
  listActiveShippingVehicles,
} from '@/services/shipping.service';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Checkout',
  robots: { index: false, follow: false },
};

export default async function CheckoutPage() {
  const language = getRequestLanguage();
  const t = getServerT(language);
  const session = await getSession();

  if (!session) {
    return (
      <div className="container space-y-8 py-10">
        <PageHeader title={t('checkout.title')} description={t('checkout.subtitle')} />
        <LoginRequired title={t('auth.loginRequiredTitle')} description={t('auth.loginRequiredDesc')} />
      </div>
    );
  }

  const [cart, addresses, shippingVehicles, deliverySettings, deliverySlots] = await Promise.all([
    getCart(session.user.id),
    listAddresses(session.user.id),
    listActiveShippingVehicles(),
    getDeliverySettings(),
    listActiveDeliveryTimeSlots(),
  ]);

  const quote = await quoteCart(session.user.id, null, shippingVehicles[0]?.id ?? null);
  const serverNow = new Date().toISOString();

  if (cart.items.length === 0) {
    return (
      <div className="container space-y-8 py-10">
        <PageHeader title={t('checkout.title')} description={t('checkout.subtitle')} />
        <EmptyState
          title={t('checkout.noItems')}
          description={t('checkout.noItemsDesc')}
          action={
            <Button asChild>
              <Link href="/products">{t('cart.browse')}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="container space-y-8 py-10">
      <PageHeader
        title={t('checkout.title')}
        description={t('checkout.subtitle')}
        action={
          <span className="text-sm text-muted-foreground">
            {t('cart.itemCount', { count: cart.itemCount })}
          </span>
        }
      />
      <CheckoutForm
        addresses={addresses}
        initialQuote={quote}
        shippingVehicles={shippingVehicles}
        deliveryEnabled={deliverySettings.is_enabled}
        deliverySlots={deliverySlots}
        serverNow={serverNow}
        itemCount={cart.itemCount}
        language={language}
        hasItems={cart.items.length > 0}
      />
    </div>
  );
}

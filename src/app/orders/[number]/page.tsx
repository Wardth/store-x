import { ArrowLeft, MapPin, Receipt, StickyNote } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { LoginRequired } from '@/components/auth/login-required';
import { CancelOrderButton } from '@/components/orders/cancel-order-button';
import { DownloadOrderPdfButton } from '@/components/orders/download-order-pdf-button';
import { OrderStatusBadge, PaymentStatusBadge } from '@/components/orders/order-status-badge';
import { Button } from '@/components/ui/button';
import { ProductThumb } from '@/components/common/product-thumb';
import { getServerT } from '@/i18n/server';
import { formatDeliverySchedule } from '@/lib/delivery';
import { getRequestLanguage } from '@/lib/language';
import { localized, money } from '@/lib/localized';
import { orderItemName } from '@/lib/order-display';
import { formatPhoneInput } from '@/lib/phone';
import { getSession } from '@/lib/session';
import { formatDate } from '@/lib/utils';
import { getOrderByNumber } from '@/services/order.service';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Detail Pesanan',
  robots: { index: false, follow: false },
};

interface OrderDetailPageProps {
  params: { number: string };
}

export default async function OrderDetailPage({ params }: OrderDetailPageProps) {
  const language = getRequestLanguage();
  const t = getServerT(language);
  const session = await getSession();

  if (!session) {
    return (
      <div className="container space-y-8 py-10">
        <LoginRequired title={t('auth.loginRequiredTitle')} description={t('auth.loginRequiredDesc')} />
      </div>
    );
  }

  const order = await getOrderByNumber(session.user.id, params.number);
  if (!order) notFound();

  const items = order.order_items ?? [];
  const address = order.shipping_address;
  const canPay = order.status === 'pending_payment' && order.payment_status !== 'paid';
  const deliverySchedule = formatDeliverySchedule(language, order.delivery_date, order.delivery_time);

  return (
    <div className="container space-y-6 py-10">
      <Link
        href="/orders"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('orders.backToOrders')}
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-6">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">{t('orders.detailTitle')}</h1>
          <p className="font-mono text-sm">{order.order_number}</p>
          <p className="text-xs text-muted-foreground">
            {t('orders.placedAt')} {formatDate(order.created_at, language, true)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DownloadOrderPdfButton order={order} size="sm" />
          <OrderStatusBadge status={order.status} />
          <PaymentStatusBadge status={order.payment_status} />
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <section className="surface-card overflow-hidden">
            <h2 className="border-b border-border px-5 py-3 text-sm font-semibold">
              {t('orders.items')}
            </h2>
            <ul className="divide-y divide-border">
              {items.map((item) => (
                <li key={item.id} className="flex gap-3 px-5 py-4">
                  <ProductThumb src={item.image_url} alt={item.product_name} className="h-16 w-16" />
                  <div className="min-w-0 flex-1 space-y-1">
                    {item.product_slug ? (
                      <Link
                        href={`/products/${item.product_slug}`}
                        className="line-clamp-2 text-sm font-medium hover:text-primary"
                      >
                        {orderItemName(item)}
                      </Link>
                    ) : (
                      <p className="line-clamp-2 text-sm font-medium">{orderItemName(item)}</p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {money(language, item.unit_price)} × {item.quantity} {t(`units.${item.unit}`)}
                    </p>
                  </div>
                  <p className="shrink-0 text-sm font-semibold">{money(language, item.subtotal)}</p>
                </li>
              ))}
            </ul>
          </section>

          {order.notes ? (
            <section className="surface-card space-y-2 p-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <StickyNote className="h-4 w-4 text-primary" aria-hidden="true" />
                {t('orders.notes')}
              </h2>
              <p className="whitespace-pre-line text-sm text-muted-foreground">{order.notes}</p>
            </section>
          ) : null}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <div className="surface-card space-y-3 p-5">
            <h2 className="text-sm font-semibold">{t('orders.total')}</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">{t('common.subtotal')}</dt>
                <dd>{money(language, order.subtotal)}</dd>
              </div>
              {order.discount_total > 0 ? (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">
                    {t('common.discount')}
                    {order.promo_code ? (
                      <span className="ml-1 font-mono text-xs">({order.promo_code})</span>
                    ) : null}
                  </dt>
                  <dd className="text-success">-{money(language, order.discount_total)}</dd>
                </div>
              ) : null}
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted-foreground">
                  {t('common.shipping')}
                  {order.shipping_vehicle_name_id || order.shipping_vehicle_name_en ? (
                    <span className="block text-xs">
                      {localized(
                        language,
                        order.shipping_vehicle_name_id,
                        order.shipping_vehicle_name_en,
                      )}
                    </span>
                  ) : null}
                </dt>
                <dd>
                  {order.shipping_fee > 0 ? money(language, order.shipping_fee) : t('common.free')}
                </dd>
              </div>
              {deliverySchedule ? (
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-muted-foreground">{t('orders.deliverySchedule')}</dt>
                  <dd className="text-right text-xs font-medium">{deliverySchedule}</dd>
                </div>
              ) : null}
              <div className="flex items-center justify-between gap-3 border-t border-border pt-2 text-base font-semibold">
                <dt>{t('common.total')}</dt>
                <dd className="text-primary">{money(language, order.total)}</dd>
              </div>
            </dl>

            {canPay ? (
              <div className="space-y-2 pt-1">
                <Button asChild className="w-full">
                  <Link href={`/payment/${order.order_number}`}>{t('orders.payNow')}</Link>
                </Button>
                <CancelOrderButton orderNumber={order.order_number} />
              </div>
            ) : null}
          </div>

          <section className="surface-card space-y-2 p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
              {t('orders.shippingAddress')}
            </h2>
            <div className="space-y-0.5 text-sm text-muted-foreground">
              <p className="font-medium text-foreground">
                {address.label} · {address.recipient_name}
              </p>
              <p>{formatPhoneInput(address.phone)}</p>
              <p>{address.detail}</p>
              <p>
                {address.district}, {address.city}, {address.province} {address.postal_code}
              </p>
            </div>
          </section>

          <section className="surface-card space-y-2 p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Receipt className="h-4 w-4 text-primary" aria-hidden="true" />
              {t('orders.paymentInfo')}
            </h2>
            <dl className="space-y-1 text-sm text-muted-foreground">
              {order.payment_method ? (
                <div className="flex justify-between gap-3">
                  <dt>{t('checkout.paymentMethod')}</dt>
                  <dd className="font-medium text-foreground">{order.payment_method}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-3">
                <dt>{t('orders.paymentStatus')}</dt>
                <dd className="font-medium text-foreground">
                  <PaymentStatusBadge status={order.payment_status} />
                </dd>
              </div>
              {order.paid_at ? (
                <div className="flex justify-between gap-3">
                  <dt>{t('orders.statusPaid')}</dt>
                  <dd className="font-medium text-foreground">
                    {formatDate(order.paid_at, language, true)}
                  </dd>
                </div>
              ) : null}
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}

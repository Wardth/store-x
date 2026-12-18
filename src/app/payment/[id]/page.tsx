import { CheckCircle2, Clock, CreditCard, Landmark, MessageCircle } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { LoginRequired } from '@/components/auth/login-required';
import { PaymentConfirmButton } from '@/components/checkout/payment-confirm-button';
import { PaymentStartButton } from '@/components/checkout/payment-start-button';
import { RefreshPaymentButton } from '@/components/checkout/refresh-payment-button';
import { DownloadOrderPdfButton } from '@/components/orders/download-order-pdf-button';
import { OrderStatusBadge, PaymentStatusBadge } from '@/components/orders/order-status-badge';
import { Button } from '@/components/ui/button';
import { storeConfig } from '@/config/store-config';
import { getServerT } from '@/i18n/server';
import { formatDeliverySchedule } from '@/lib/delivery';
import { isDemoMode } from '@/lib/demo/mode';
import { isMidtransConfigured } from '@/lib/env';
import { getRequestLanguage } from '@/lib/language';
import { localized, money } from '@/lib/localized';
import { getSession } from '@/lib/session';
import { formatDate } from '@/lib/utils';
import { getOrderByNumber } from '@/services/order.service';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Pembayaran',
  robots: { index: false, follow: false },
};

interface PaymentPageProps {
  params: { id: string };
}

export default async function PaymentPage({ params }: PaymentPageProps) {
  const language = getRequestLanguage();
  const t = getServerT(language);
  const session = await getSession();

  if (!session) {
    return (
      <div className="container max-w-3xl space-y-8 py-10">
        <LoginRequired title={t('auth.loginRequiredTitle')} description={t('auth.loginRequiredDesc')} />
      </div>
    );
  }

  const order = await getOrderByNumber(session.user.id, params.id);
  if (!order) notFound();

  const isPaid = order.payment_status === 'paid';
  const canPay = !isPaid && order.status === 'pending_payment';
  const demoMode = isDemoMode();
  // Midtrans is configured, so a missing token can be retried from this page.
  const canPrepareSnap = !demoMode && isMidtransConfigured();
  const deliverySchedule = formatDeliverySchedule(language, order.delivery_date, order.delivery_time);
  const whatsappHref = `https://wa.me/${storeConfig.whatsapp}?text=${encodeURIComponent(
    `${t('payment.orderNumber')}: ${order.order_number}`,
  )}`;

  return (
    <div className="container max-w-3xl space-y-6 py-10">
      <header className="space-y-2 text-center">
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          {isPaid ? (
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          ) : (
            <Clock className="h-6 w-6" aria-hidden="true" />
          )}
        </span>
        <h1 className="text-2xl font-semibold tracking-tight">
          {isPaid ? t('payment.statusPaid') : t('payment.title')}
        </h1>
        <p className="text-sm text-muted-foreground">
          {isPaid ? t('payment.paidSuccess') : t('payment.subtitle')}
        </p>
      </header>

      <section className="surface-card space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              {t('payment.orderNumber')}
            </p>
            <p className="font-mono text-sm font-semibold">{order.order_number}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <OrderStatusBadge status={order.status} />
            <PaymentStatusBadge status={order.payment_status} />
          </div>
        </div>
        <div className="border-t border-border pt-3">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">
            {t('payment.amount')}
          </p>
          <p className="text-2xl font-semibold text-primary">{money(language, order.total)}</p>
          {order.shipping_vehicle_name_id || order.shipping_vehicle_name_en ? (
            <p className="mt-1 text-xs text-muted-foreground">
              {t('checkout.shippingMethod')}:{' '}
              {localized(
                language,
                order.shipping_vehicle_name_id,
                order.shipping_vehicle_name_en,
              )}{' '}
              · {order.shipping_fee > 0 ? money(language, order.shipping_fee) : t('common.free')}
            </p>
          ) : null}
          {deliverySchedule ? (
            <p className="mt-1 text-xs text-muted-foreground">
              {t('orders.deliverySchedule')}: {deliverySchedule}
            </p>
          ) : null}
        </div>
        {order.expires_at && canPay ? (
          <p className="text-xs text-muted-foreground">
            {t('payment.expiresAt', { date: formatDate(order.expires_at, language, true) })}
          </p>
        ) : null}
      </section>

      {canPay ? (
        <section className="surface-card space-y-3 p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <CreditCard className="h-4 w-4 text-primary" aria-hidden="true" />
            {t('payment.methods')}
          </h2>

          {order.snap_redirect_url ? (
            <>
              <p className="text-sm text-muted-foreground">{t('payment.step1')}</p>
              <PaymentConfirmButton order={order} snapRedirectUrl={order.snap_redirect_url} />
            </>
          ) : (
            <div className="space-y-3">
              {canPrepareSnap ? (
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">{t('payment.snapRetryDesc')}</p>
                  <PaymentStartButton orderNumber={order.order_number} />
                </div>
              ) : (
                <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
                  <p className="font-medium">{t('payment.snapUnavailable')}</p>
                  <p className="text-muted-foreground">{t('payment.snapUnavailableDesc')}</p>
                </div>
              )}
              <div className="space-y-2">
                <p className="flex items-center gap-2 text-sm font-medium">
                  <Landmark className="h-4 w-4 text-primary" aria-hidden="true" />
                  {t('payment.bankAccounts')}
                </p>
                <ul className="space-y-2">
                  {storeConfig.bankAccounts.map((account) => (
                    <li
                      key={account.accountNumber}
                      className="rounded-md border border-border px-3 py-2 text-sm"
                    >
                      <p className="font-medium">
                        {account.bank} · {account.accountNumber}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {t('payment.accountName')}: {account.accountName}
                      </p>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted-foreground">{t('payment.transferNote')}</p>
              </div>
              <Button asChild variant="secondary" className="w-full">
                <a href={whatsappHref} target="_blank" rel="noopener noreferrer">
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  {t('payment.contactSupport')}
                </a>
              </Button>
            </div>
          )}

          {demoMode ? (
            <p className="rounded-md border border-dashed border-primary/30 bg-primary/5 p-3 text-xs text-muted-foreground">
              {t('payment.demoHint')}
            </p>
          ) : null}
          <RefreshPaymentButton orderNumber={order.order_number} demoMode={demoMode} />
        </section>
      ) : null}

      {!canPay && !isPaid ? (
        <section className="surface-card space-y-2 p-5 text-sm">
          <p className="font-medium">{t('payment.statusFailed')}</p>
          <p className="text-muted-foreground">{t('payment.snapUnavailableDesc')}</p>
          <Button asChild variant="secondary" className="w-full">
            <a href={whatsappHref} target="_blank" rel="noopener noreferrer">
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              {t('payment.contactSupport')}
            </a>
          </Button>
        </section>
      ) : null}

      <div className="flex flex-wrap justify-center gap-2">
        <DownloadOrderPdfButton order={order} />
        <Button asChild variant="outline">
          <Link href={`/orders/${order.order_number}`}>{t('checkout.viewOrder')}</Link>
        </Button>
        <Button asChild variant="ghost">
          <Link href="/products">{t('common.continueShopping')}</Link>
        </Button>
      </div>
    </div>
  );
}

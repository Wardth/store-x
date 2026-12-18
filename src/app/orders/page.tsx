import type { Metadata } from 'next';
import Link from 'next/link';

import { LoginRequired } from '@/components/auth/login-required';
import { CancelOrderButton } from '@/components/orders/cancel-order-button';
import { OrderStatusBadge, PaymentStatusBadge } from '@/components/orders/order-status-badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { Pagination } from '@/components/ui/pagination';
import { getServerT } from '@/i18n/server';
import { getRequestLanguage } from '@/lib/language';
import { money } from '@/lib/localized';
import { orderItemName } from '@/lib/order-display';
import { getSession } from '@/lib/session';
import { formatDate } from '@/lib/utils';
import { listOrders } from '@/services/order.service';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Riwayat Pesanan',
  robots: { index: false, follow: false },
};

interface OrdersPageProps {
  searchParams: { page?: string };
}

export default async function OrdersPage({ searchParams }: OrdersPageProps) {
  const language = getRequestLanguage();
  const t = getServerT(language);
  const session = await getSession();

  if (!session) {
    return (
      <div className="container space-y-8 py-10">
        <h1 className="text-2xl font-semibold tracking-tight">{t('orders.title')}</h1>
        <LoginRequired title={t('auth.loginRequiredTitle')} description={t('auth.loginRequiredDesc')} />
      </div>
    );
  }

  const page = Math.max(1, Number.parseInt(searchParams.page ?? '1', 10) || 1);
  const result = await listOrders(session.user.id, page);

  return (
    <div className="container space-y-8 py-10">
      <header className="space-y-1.5 border-b border-border pb-6">
        <h1 className="text-2xl font-semibold tracking-tight">{t('orders.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('orders.subtitle')}</p>
      </header>

      {result.orders.length === 0 ? (
        <EmptyState
          title={t('orders.empty')}
          description={t('orders.emptyDesc')}
          action={
            <Button asChild>
              <Link href="/products">{t('cart.browse')}</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          <ul className="space-y-4">
            {result.orders.map((order) => {
              const items = order.order_items ?? [];
              const canPay = order.status === 'pending_payment' && order.payment_status !== 'paid';

              return (
                <li key={order.id} className="surface-card space-y-4 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="font-mono text-sm font-semibold">{order.order_number}</p>
                      <p className="text-xs text-muted-foreground">
                        {t('orders.placedAt')} {formatDate(order.created_at, language)} ·{' '}
                        {t('orders.itemsCount', { count: items.length })}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <OrderStatusBadge status={order.status} />
                      <PaymentStatusBadge status={order.payment_status} />
                    </div>
                  </div>

                  <ul className="space-y-1 text-sm text-muted-foreground">
                    {items.slice(0, 3).map((item) => (
                      <li key={item.id} className="flex justify-between gap-3">
                        <span className="truncate">
                          {orderItemName(item)} × {item.quantity}
                        </span>
                        <span className="shrink-0">{money(language, item.subtotal)}</span>
                      </li>
                    ))}
                    {items.length > 3 ? <li>+{items.length - 3}</li> : null}
                  </ul>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                    <p className="text-sm">
                      <span className="text-muted-foreground">{t('orders.total')}: </span>
                      <span className="font-semibold text-primary">{money(language, order.total)}</span>
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/orders/${order.order_number}`}>{t('orders.viewDetail')}</Link>
                      </Button>
                      {canPay ? (
                        <Button asChild size="sm">
                          <Link href={`/payment/${order.order_number}`}>{t('orders.payNow')}</Link>
                        </Button>
                      ) : null}
                      {canPay ? <CancelOrderButton orderNumber={order.order_number} /> : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          <Pagination
            page={result.page}
            totalPages={result.totalPages}
            basePath="/orders"
            labels={{
              prev: t('common.prev'),
              next: t('common.next'),
              pageOf: t('common.page'),
            }}
          />
        </div>
      )}
    </div>
  );
}

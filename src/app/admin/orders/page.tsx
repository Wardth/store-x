import { ClipboardList, MapPin, Truck, UserRound } from 'lucide-react';
import type { Metadata } from 'next';

import { OrderStatusBadge, PaymentStatusBadge } from '@/components/orders/order-status-badge';
import { EmptyState } from '@/components/ui/feedback';
import { Pagination } from '@/components/ui/pagination';
import { getServerT } from '@/i18n/server';
import { isOwner } from '@/lib/admin';
import { formatDeliverySchedule } from '@/lib/delivery';
import { getRequestLanguage } from '@/lib/language';
import { localized, money } from '@/lib/localized';
import { orderItemName } from '@/lib/order-display';
import { formatPhoneInput } from '@/lib/phone';
import { getSession } from '@/lib/session';
import { formatDate } from '@/lib/utils';
import { listAdminOrders } from '@/services/order.service';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Pesanan Masuk',
  robots: { index: false, follow: false },
};

interface AdminOrdersPageProps {
  searchParams: { page?: string };
}

export default async function AdminOrdersPage({ searchParams }: AdminOrdersPageProps) {
  const session = await getSession();
  // The layout renders the login/permission gate; never fetch data for guests.
  if (!session || !isOwner(session.user)) return null;

  const language = getRequestLanguage();
  const t = getServerT(language);
  const page = Math.max(1, Number.parseInt(searchParams.page ?? '1', 10) || 1);
  const result = await listAdminOrders(page);

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <ClipboardList className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('admin.ordersTitle')}
          </h2>
          <p className="text-sm text-muted-foreground">{t('admin.ordersDesc')}</p>
        </div>
        <span className="rounded-full border border-border px-3 py-1 text-xs font-medium text-muted-foreground">
          {t('admin.orderCount', { count: result.total })}
        </span>
      </div>

      {result.orders.length === 0 ? (
        <EmptyState title={t('admin.ordersEmpty')} description={t('admin.ordersEmptyDesc')} />
      ) : (
        <div className="space-y-4">
          <ul className="space-y-4">
            {result.orders.map((order) => {
              const items = order.order_items ?? [];
              const vehicleName =
                order.shipping_vehicle_name_id || order.shipping_vehicle_name_en
                  ? localized(
                      language,
                      order.shipping_vehicle_name_id,
                      order.shipping_vehicle_name_en,
                    )
                  : t('admin.noShippingVehicle');
              const customer = order.profile;
              const deliverySchedule = formatDeliverySchedule(
                language,
                order.delivery_date,
                order.delivery_time,
              );

              return (
                <li key={order.id} className="surface-card space-y-4 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="font-mono text-sm font-semibold">{order.order_number}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(order.created_at, language, true)} ·{' '}
                        {t('admin.orderItemsCount', { count: items.length })}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <OrderStatusBadge status={order.status} />
                      <PaymentStatusBadge status={order.payment_status} />
                    </div>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-2 rounded-md border border-border p-3 text-sm">
                      <p className="flex items-center gap-2 font-medium">
                        <UserRound className="h-4 w-4 text-primary" aria-hidden="true" />
                        {t('admin.customer')}
                      </p>
                      <p className="font-medium">
                        {customer?.full_name ?? t('admin.customerUnknown')}
                      </p>
                      {customer?.email ? (
                        <p className="text-xs text-muted-foreground">{customer.email}</p>
                      ) : null}
                      {customer?.phone ? (
                        <p className="text-xs text-muted-foreground">
                          {formatPhoneInput(customer.phone)}
                        </p>
                      ) : null}
                      <p className="flex items-center gap-2 pt-1 text-xs text-muted-foreground">
                        <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                        {vehicleName} ·{' '}
                        {order.shipping_fee > 0
                          ? money(language, order.shipping_fee)
                          : t('common.free')}
                      </p>
                      {deliverySchedule ? (
                        <p className="text-xs text-muted-foreground">
                          {t('orders.deliverySchedule')}: {deliverySchedule}
                        </p>
                      ) : null}
                    </div>

                    <div className="space-y-1 rounded-md border border-border p-3 text-sm">
                      <p className="flex items-center gap-2 font-medium">
                        <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
                        {t('admin.deliveryAddress')}
                      </p>
                      <p className="font-medium">
                        {order.shipping_address.label} · {order.shipping_address.recipient_name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {order.shipping_address.detail}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {order.shipping_address.district}, {order.shipping_address.city},{' '}
                        {order.shipping_address.province} {order.shipping_address.postal_code}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5 border-t border-border pt-3 text-sm">
                    {items.slice(0, 4).map((item) => (
                      <div key={item.id} className="flex justify-between gap-3">
                        <span className="truncate text-muted-foreground">
                          {orderItemName(item)} × {item.quantity}
                        </span>
                        <span className="shrink-0">{money(language, item.subtotal)}</span>
                      </div>
                    ))}
                    {items.length > 4 ? (
                      <p className="text-xs text-muted-foreground">
                        +{items.length - 4} {t('admin.moreItems')}
                      </p>
                    ) : null}
                    <div className="flex items-center justify-between gap-3 border-t border-border pt-2 font-semibold">
                      <span>{t('orders.total')}</span>
                      <span className="text-primary">{money(language, order.total)}</span>
                    </div>
                  </div>

                  {order.notes ? (
                    <p className="rounded-md bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">
                      {t('orders.notes')}: {order.notes}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>

          <Pagination
            page={result.page}
            totalPages={result.totalPages}
            basePath="/admin/orders"
            labels={{
              prev: t('common.prev'),
              next: t('common.next'),
              pageOf: t('common.page'),
            }}
          />
        </div>
      )}
    </section>
  );
}


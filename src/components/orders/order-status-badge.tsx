'use client';

import { useTranslation } from 'react-i18next';

import { Badge, type BadgeProps } from '@/components/ui/feedback';
import type { OrderStatus, PaymentStatus } from '@/types';

const ORDER_STATUS_META: Record<OrderStatus, { key: string; variant: BadgeProps['variant'] }> = {
  pending_payment: { key: 'orders.statusPendingPayment', variant: 'warning' },
  paid: { key: 'orders.statusPaid', variant: 'success' },
  processing: { key: 'orders.statusProcessing', variant: 'accent' },
  shipped: { key: 'orders.statusShipped', variant: 'accent' },
  completed: { key: 'orders.statusCompleted', variant: 'success' },
  cancelled: { key: 'orders.statusCancelled', variant: 'secondary' },
  expired: { key: 'orders.statusExpired', variant: 'destructive' },
};

const PAYMENT_STATUS_META: Record<PaymentStatus, { key: string; variant: BadgeProps['variant'] }> = {
  unpaid: { key: 'orders.payUnpaid', variant: 'warning' },
  pending: { key: 'orders.payPending', variant: 'warning' },
  paid: { key: 'orders.payPaid', variant: 'success' },
  failed: { key: 'orders.payFailed', variant: 'destructive' },
  expired: { key: 'orders.payExpired', variant: 'destructive' },
  refunded: { key: 'orders.payRefunded', variant: 'secondary' },
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const { t } = useTranslation();
  const meta = ORDER_STATUS_META[status] ?? ORDER_STATUS_META.pending_payment;
  return <Badge variant={meta.variant}>{t(meta.key)}</Badge>;
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const { t } = useTranslation();
  const meta = PAYMENT_STATUS_META[status] ?? PAYMENT_STATUS_META.unpaid;
  return <Badge variant={meta.variant}>{t(meta.key)}</Badge>;
}

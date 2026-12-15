'use client';

import { CreditCard } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { OrderReviewDialog } from '@/components/orders/order-review-dialog';
import { Button } from '@/components/ui/button';
import { normalizeLanguage } from '@/i18n/resources';
import { formatDeliverySchedule } from '@/lib/delivery';
import { localized } from '@/lib/localized';
import type { Order } from '@/types';

/**
 * Payment page CTA: shows a final review popup (recipient, phone, address,
 * schedule, totals) before redirecting to the Midtrans Snap page.
 */
export function PaymentConfirmButton({
  order,
  snapRedirectUrl,
}: {
  order: Order;
  snapRedirectUrl: string;
}) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);

  const language = normalizeLanguage(i18n.resolvedLanguage ?? i18n.language);
  const schedule = formatDeliverySchedule(language, order.delivery_date, order.delivery_time);
  const vehicle = localized(
    language,
    order.shipping_vehicle_name_id,
    order.shipping_vehicle_name_en,
  );

  function confirmPayment() {
    setIsRedirecting(true);
    setOpen(false);
    window.location.href = snapRedirectUrl;
  }

  return (
    <>
      <Button type="button" size="lg" className="w-full" onClick={() => setOpen(true)}>
        <CreditCard className="h-4 w-4" aria-hidden="true" />
        {t('payment.payNow')}
      </Button>

      <OrderReviewDialog
        open={open}
        onOpenChange={setOpen}
        address={order.shipping_address}
        deliveryVehicle={vehicle || null}
        deliverySchedule={schedule}
        notes={order.notes}
        promoCode={order.promo_code}
        itemCount={order.order_items?.length}
        subtotal={order.subtotal}
        discountTotal={order.discount_total}
        shippingFee={order.shipping_fee}
        total={order.total}
        language={language}
        isSubmitting={isRedirecting}
        confirmLabel={t('payment.payNow')}
        onConfirm={confirmPayment}
      />
    </>
  );
}

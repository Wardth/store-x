'use client';

import { CheckCircle2, Clock, MapPin, StickyNote, Ticket, Truck, UserRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import type { AppLanguage } from '@/i18n/config';
import { money } from '@/lib/localized';
import { formatPhoneInput } from '@/lib/phone';
import type { OrderAddressSnapshot } from '@/types';

/**
 * Final review shown before a buyer creates an order / opens the payment page.
 * The buyer can verify recipient name, phone, address, delivery schedule and totals.
 */
export function OrderReviewDialog({
  open,
  onOpenChange,
  address,
  deliveryVehicle,
  deliverySchedule,
  notes,
  promoCode,
  itemCount,
  subtotal,
  discountTotal,
  shippingFee,
  total,
  language,
  isSubmitting = false,
  confirmLabel,
  confirmBusyLabel,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  address: OrderAddressSnapshot | null;
  deliveryVehicle?: string | null;
  deliverySchedule?: string | null;
  notes?: string | null;
  promoCode?: string | null;
  itemCount?: number;
  subtotal: number;
  discountTotal: number;
  shippingFee: number;
  total: number;
  language: AppLanguage;
  isSubmitting?: boolean;
  confirmLabel: string;
  confirmBusyLabel?: string;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (isSubmitting) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-xl">
        <DialogTitle className="flex items-center gap-2 pr-8">
          <CheckCircle2 className="h-5 w-5 text-primary" aria-hidden="true" />
          {t('checkout.confirmTitle')}
        </DialogTitle>
        <DialogDescription>{t('checkout.confirmDesc')}</DialogDescription>

        <div className="mt-5 space-y-4">
          <section className="space-y-2 rounded-md border border-border p-4 text-sm">
            <h3 className="flex items-center gap-2 font-semibold">
              <UserRound className="h-4 w-4 text-primary" aria-hidden="true" />
              {t('checkout.confirmRecipient')}
            </h3>
            {address ? (
              <div className="space-y-1 text-muted-foreground">
                <p className="font-medium text-foreground">
                  {address.recipient_name}
                  {address.label ? (
                    <span className="ml-2 text-xs font-normal">({address.label})</span>
                  ) : null}
                </p>
                <p>{formatPhoneInput(address.phone)}</p>
                <p className="flex items-start gap-1.5">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {address.detail}, {address.district}, {address.city}, {address.province}{' '}
                    {address.postal_code}
                  </span>
                </p>
              </div>
            ) : (
              <p className="text-muted-foreground">{t('checkout.noAddress')}</p>
            )}
          </section>

          <section className="space-y-2 rounded-md border border-border p-4 text-sm">
            <h3 className="flex items-center gap-2 font-semibold">
              <Truck className="h-4 w-4 text-primary" aria-hidden="true" />
              {t('checkout.confirmDelivery')}
            </h3>
            <dl className="space-y-1 text-muted-foreground">
              {deliveryVehicle ? (
                <div className="flex justify-between gap-3">
                  <dt>{t('checkout.shippingMethod')}</dt>
                  <dd className="font-medium text-foreground">{deliveryVehicle}</dd>
                </div>
              ) : null}
              {deliverySchedule ? (
                <div className="flex justify-between gap-3">
                  <dt className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('checkout.deliverySchedule')}
                  </dt>
                  <dd className="font-medium text-foreground">{deliverySchedule}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-3">
                <dt>{t('common.shipping')}</dt>
                <dd className="font-medium text-foreground">
                  {shippingFee > 0 ? money(language, shippingFee) : t('common.free')}
                </dd>
              </div>
              {notes ? (
                <div className="flex items-start justify-between gap-3 pt-1">
                  <dt className="flex items-center gap-1.5">
                    <StickyNote className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('orders.notes')}
                  </dt>
                  <dd className="max-w-[70%] text-right font-medium text-foreground">
                    {notes}
                  </dd>
                </div>
              ) : null}
            </dl>
          </section>

          <section className="space-y-2 rounded-md border border-border p-4 text-sm">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-semibold">{t('checkout.summary')}</h3>
              {typeof itemCount === 'number' ? (
                <span className="text-xs text-muted-foreground">
                  {t('cart.itemCount', { count: itemCount })}
                </span>
              ) : null}
            </div>
            <dl className="space-y-1.5">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{t('common.subtotal')}</dt>
                <dd>{money(language, subtotal)}</dd>
              </div>
              {discountTotal > 0 ? (
                <div className="flex justify-between gap-3">
                  <dt className="flex items-center gap-1.5 text-muted-foreground">
                    <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('common.discount')}
                    {promoCode ? (
                      <span className="font-mono text-xs">({promoCode})</span>
                    ) : null}
                  </dt>
                  <dd className="text-success">-{money(language, discountTotal)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{t('common.shipping')}</dt>
                <dd>{shippingFee > 0 ? money(language, shippingFee) : t('common.free')}</dd>
              </div>
              <div className="flex justify-between gap-3 border-t border-border pt-2 text-base font-semibold">
                <dt>{t('common.total')}</dt>
                <dd className="text-primary">{money(language, total)}</dd>
              </div>
            </dl>
          </section>
        </div>

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            {t('common.back')}
          </Button>
          <Button type="button" onClick={onConfirm} isLoading={isSubmitting}>
            {isSubmitting ? confirmBusyLabel ?? t('common.processing') : confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

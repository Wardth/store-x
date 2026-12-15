'use client';

import { Clock, MapPin, ShieldCheck, Ticket, Truck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { OrderReviewDialog } from '@/components/orders/order-review-dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/feedback';
import { FieldError, Input, Label, Textarea } from '@/components/ui/input';
import type { AppLanguage } from '@/i18n/config';
import { apiFetch, resolveApiError } from '@/lib/api-client';
import { emitCartUpdated } from '@/lib/cart-events';
import {
  formatStoreDate,
  getAvailableSlotsForDate,
  getDeliveryDateOptions,
} from '@/lib/delivery';
import { localizedDescription } from '@/lib/localize';
import { localized, money } from '@/lib/localized';
import { formatPhoneInput } from '@/lib/phone';
import { cn } from '@/lib/utils';
import type { Address, DeliveryTimeSlot, QuoteResult, ShippingVehicle } from '@/types';

interface CheckoutResponse {
  orderNumber: string;
  snapRedirectUrl: string | null;
  total: number;
}

interface PromoValidateResponse {
  quote: QuoteResult;
  applied: boolean;
  messageKey: string | null;
}

export function CheckoutForm({
  addresses,
  initialQuote,
  shippingVehicles,
  deliveryEnabled,
  deliverySlots,
  serverNow,
  itemCount,
  language,
  hasItems,
}: {
  addresses: Address[];
  initialQuote: QuoteResult;
  shippingVehicles: ShippingVehicle[];
  deliveryEnabled: boolean;
  deliverySlots: DeliveryTimeSlot[];
  serverNow: string;
  itemCount: number;
  language: AppLanguage;
  hasItems: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();

  const defaultAddressId =
    addresses.find((address) => address.is_default)?.id ?? addresses[0]?.id ?? '';
  const defaultVehicleId =
    initialQuote.shippingVehicleId ?? shippingVehicles[0]?.id ?? '';

  const initialNow = (() => {
    const parsed = new Date(serverNow);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  })();
  const initialDates = getDeliveryDateOptions(initialNow);
  const initialTodaySlots = getAvailableSlotsForDate(deliverySlots, initialDates.today, initialNow);
  const initialTomorrowSlots = getAvailableSlotsForDate(
    deliverySlots,
    initialDates.tomorrow,
    initialNow,
  );
  const initialDeliveryDate =
    deliveryEnabled && initialTodaySlots.length === 0 && initialTomorrowSlots.length > 0
      ? initialDates.tomorrow
      : initialDates.today;
  const initialDeliveryTime =
    (initialDeliveryDate === initialDates.today ? initialTodaySlots : initialTomorrowSlots)[0]
      ?.time_of_day ?? '';

  const [addressId, setAddressId] = useState(defaultAddressId);
  const [shippingVehicleId, setShippingVehicleId] = useState(defaultVehicleId);
  const [notes, setNotes] = useState('');
  const [promoInput, setPromoInput] = useState('');
  const [promoCode, setPromoCode] = useState<string | null>(initialQuote.promoCode);
  const [quote, setQuote] = useState<QuoteResult>(initialQuote);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  const [isQuoting, setIsQuoting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [now, setNow] = useState(initialNow);
  const [deliveryDate, setDeliveryDate] = useState(initialDeliveryDate);
  const [deliveryTime, setDeliveryTime] = useState(initialDeliveryTime);

  const dateOptions = getDeliveryDateOptions(now);
  const todaySlots = getAvailableSlotsForDate(deliverySlots, dateOptions.today, now);
  const tomorrowSlots = getAvailableSlotsForDate(deliverySlots, dateOptions.tomorrow, now);
  const selectedDateSlots = deliveryDate === dateOptions.today ? todaySlots : tomorrowSlots;
  const selectedAddress = addresses.find((address) => address.id === addressId) ?? null;
  const selectedVehicle = shippingVehicles.find((vehicle) => vehicle.id === shippingVehicleId) ?? null;

  // Refresh availability every 30 seconds so passed hours disappear automatically.
  useEffect(() => {
    if (!deliveryEnabled) return;
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, [deliveryEnabled]);

  // Keep the selected date/time valid as slots expire or the owner edits hours.
  useEffect(() => {
    if (!deliveryEnabled) return;

    const currentDates = getDeliveryDateOptions(now);
    const allowedDate =
      deliveryDate === currentDates.today || deliveryDate === currentDates.tomorrow;
    const nextDate = allowedDate
      ? deliveryDate
      : getAvailableSlotsForDate(deliverySlots, currentDates.today, now).length > 0
        ? currentDates.today
        : currentDates.tomorrow;
    const slotsForDate = getAvailableSlotsForDate(deliverySlots, nextDate, now);

    if (nextDate !== deliveryDate) setDeliveryDate(nextDate);
    if (!slotsForDate.some((slot) => slot.time_of_day === deliveryTime)) {
      setDeliveryTime(slotsForDate[0]?.time_of_day ?? '');
    }
  }, [now, deliveryEnabled, deliverySlots, deliveryDate, deliveryTime]);

  function selectDeliveryDate(nextDate: string) {
    setDeliveryDate(nextDate);
    const slots = getAvailableSlotsForDate(deliverySlots, nextDate, now);
    if (!slots.some((slot) => slot.time_of_day === deliveryTime)) {
      setDeliveryTime(slots[0]?.time_of_day ?? '');
    }
  }

  async function recalculateQuote(nextPromoCode: string | null, nextVehicleId: string) {
    setIsQuoting(true);
    setQuoteError(null);

    try {
      const result = await apiFetch<{ quote: QuoteResult }>('/api/checkout/quote', {
        method: 'POST',
        body: JSON.stringify({
          promoCode: nextPromoCode ?? undefined,
          shippingVehicleId: nextVehicleId || undefined,
        }),
      });
      setQuote(result.quote);
      return result.quote;
    } catch (error) {
      setQuoteError(resolveApiError(error, t));
      return null;
    } finally {
      setIsQuoting(false);
    }
  }

  async function selectShippingVehicle(nextVehicleId: string) {
    if (nextVehicleId === shippingVehicleId || isQuoting) return;
    setShippingVehicleId(nextVehicleId);
    const nextQuote = await recalculateQuote(promoCode, nextVehicleId);
    if (!nextQuote) setShippingVehicleId(shippingVehicleId);
  }

  async function applyPromo() {
    const code = promoInput.trim().toUpperCase();
    if (!code || isApplying) return;

    setIsApplying(true);
    setPromoError(null);

    try {
      const result = await apiFetch<PromoValidateResponse>('/api/promo/validate', {
        method: 'POST',
        body: JSON.stringify({
          code,
          shippingVehicleId: shippingVehicleId || undefined,
        }),
      });

      setQuote(result.quote);
      if (result.applied) {
        setPromoCode(result.quote.promoCode ?? code);
        toast.success(t('toast.promoApplied', { code }));
      } else {
        setPromoError(result.messageKey ? t(result.messageKey) : t('errors.promoInvalid'));
      }
    } catch (error) {
      setPromoError(resolveApiError(error, t));
    } finally {
      setIsApplying(false);
    }
  }

  async function removePromo() {
    setPromoCode(null);
    setPromoInput('');
    setPromoError(null);
    await recalculateQuote(null, shippingVehicleId);
    toast.success(t('toast.promoRemoved'));
  }

  function requestPlaceOrder() {
    if (isSubmitting || !addressId || !shippingVehicleId) return;
    if (!deliveryEnabled) {
      toast.error(t('errors.deliveryDisabled'));
      return;
    }
    if (!deliveryDate || !deliveryTime) {
      toast.error(t('errors.deliveryTimeRequired'));
      return;
    }
    setIsConfirmOpen(true);
  }

  async function submitOrder() {
    if (isSubmitting || !addressId || !shippingVehicleId) return;

    setIsSubmitting(true);
    try {
      const result = await apiFetch<CheckoutResponse>('/api/checkout', {
        method: 'POST',
        body: JSON.stringify({
          addressId,
          promoCode: promoCode ?? undefined,
          notes: notes.trim() ? notes.trim() : undefined,
          shippingVehicleId,
          deliveryDate: deliveryEnabled ? deliveryDate : undefined,
          deliveryTime: deliveryEnabled ? deliveryTime : undefined,
        }),
      });

      setIsConfirmOpen(false);
      emitCartUpdated(0);
      toast.success(t('toast.orderCreated'));

      if (result.snapRedirectUrl) {
        window.location.href = result.snapRedirectUrl;
        return;
      }

      router.push(`/payment/${result.orderNumber}`);
    } catch (error) {
      setIsConfirmOpen(false);
      toast.error(resolveApiError(error, t));
    } finally {
      setIsSubmitting(false);
    }
  }

  const scheduleLabel =
    deliveryEnabled && deliveryDate && deliveryTime
      ? `${
          deliveryDate === dateOptions.today
            ? t('checkout.deliveryToday')
            : t('checkout.deliveryTomorrow')
        } (${formatStoreDate(language, deliveryDate)}), ${deliveryTime}`
      : null;

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
      <div className="space-y-6">
        <section className="surface-card space-y-4 p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
              {t('checkout.shippingAddress')}
            </h2>
            <Button asChild variant="ghost" size="sm">
              <Link href="/addresses">{t('checkout.changeAddress')}</Link>
            </Button>
          </div>

          {addresses.length === 0 ? (
            <div className="space-y-3 rounded-md border border-dashed border-border p-4">
              <p className="text-sm font-medium">{t('checkout.noAddress')}</p>
              <p className="text-sm text-muted-foreground">{t('checkout.noAddressDesc')}</p>
              <Button asChild size="sm">
                <Link href="/addresses">{t('checkout.addAddress')}</Link>
              </Button>
            </div>
          ) : (
            <ul className="space-y-3">
              {addresses.map((address) => (
                <li key={address.id}>
                  <label
                    className={cn(
                      'flex cursor-pointer gap-3 rounded-md border p-4 transition-colors',
                      addressId === address.id
                        ? 'border-primary bg-primary/5'
                        : 'border-border hover:border-primary/40',
                    )}
                  >
                    <input
                      type="radio"
                      name="addressId"
                      value={address.id}
                      checked={addressId === address.id}
                      onChange={() => setAddressId(address.id)}
                      className="mt-1 h-4 w-4 accent-primary"
                    />
                    <span className="space-y-1 text-sm">
                      <span className="flex flex-wrap items-center gap-2 font-medium">
                        {address.label}
                        {address.is_default ? (
                          <Badge variant="secondary">{t('address.default')}</Badge>
                        ) : null}
                      </span>
                      <span className="block text-muted-foreground">
                        {address.recipient_name} · {formatPhoneInput(address.phone)}
                      </span>
                      <span className="block text-muted-foreground">
                        {address.detail}, {address.district}, {address.city}, {address.province}{' '}
                        {address.postal_code}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="surface-card space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Truck className="h-4 w-4 text-primary" aria-hidden="true" />
              {t('checkout.shippingMethod')}
            </h2>
            {isQuoting ? (
              <span className="text-xs text-muted-foreground">{t('checkout.shippingUpdating')}</span>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">{t('checkout.shippingMethodDesc')}</p>

          {!deliveryEnabled ? (
            <div className="space-y-1 rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm">
              <p className="font-medium text-destructive">{t('checkout.deliveryDisabledTitle')}</p>
              <p className="text-muted-foreground">{t('checkout.deliveryDisabledDesc')}</p>
            </div>
          ) : shippingVehicles.length === 0 ? (
            <div className="space-y-1 rounded-md border border-dashed border-destructive/40 bg-destructive/5 p-4 text-sm">
              <p className="font-medium text-destructive">{t('checkout.noShipping')}</p>
              <p className="text-muted-foreground">{t('checkout.noShippingDesc')}</p>
            </div>
          ) : (
            <>
            <ul className="space-y-3">
              {shippingVehicles.map((vehicle) => (
                <li key={vehicle.id}>
                  <label
                    className={cn(
                      'flex cursor-pointer items-start gap-3 rounded-md border p-4 transition-colors',
                      shippingVehicleId === vehicle.id
                        ? 'border-primary bg-primary/5'
                        : 'border-border hover:border-primary/40',
                    )}
                  >
                    <input
                      type="radio"
                      name="shippingVehicleId"
                      value={vehicle.id}
                      checked={shippingVehicleId === vehicle.id}
                      onChange={() => void selectShippingVehicle(vehicle.id)}
                      disabled={isQuoting}
                      className="mt-1 h-4 w-4 accent-primary"
                    />
                    <span className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-2 text-sm">
                      <span className="space-y-1">
                        <span className="block font-medium">
                          {localized(language, vehicle.name_id, vehicle.name_en)}
                        </span>
                        <span className="block text-muted-foreground">
                          {localizedDescription(
                            language,
                            vehicle.description_id,
                            vehicle.description_en,
                          )}
                        </span>
                      </span>
                      <span className="font-semibold text-primary">
                        {vehicle.fee > 0 ? money(language, vehicle.fee) : t('common.free')}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>

            <div className="space-y-3 border-t border-border pt-4">
              <div className="space-y-1">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
                  {t('checkout.deliverySchedule')}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {t('checkout.deliveryScheduleDesc')}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => selectDeliveryDate(dateOptions.today)}
                  disabled={todaySlots.length === 0}
                  aria-pressed={deliveryDate === dateOptions.today}
                  className={cn(
                    'rounded-md border px-3 py-2 text-left text-sm transition-colors',
                    deliveryDate === dateOptions.today
                      ? 'border-primary bg-primary/5 text-primary'
                      : 'border-border hover:border-primary/40',
                    todaySlots.length === 0 && 'cursor-not-allowed opacity-50',
                  )}
                >
                  <span className="block text-xs text-muted-foreground">
                    {t('checkout.deliveryToday')}
                  </span>
                  <span className="block font-medium">
                    {formatStoreDate(language, dateOptions.today)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => selectDeliveryDate(dateOptions.tomorrow)}
                  disabled={tomorrowSlots.length === 0}
                  aria-pressed={deliveryDate === dateOptions.tomorrow}
                  className={cn(
                    'rounded-md border px-3 py-2 text-left text-sm transition-colors',
                    deliveryDate === dateOptions.tomorrow
                      ? 'border-primary bg-primary/5 text-primary'
                      : 'border-border hover:border-primary/40',
                    tomorrowSlots.length === 0 && 'cursor-not-allowed opacity-50',
                  )}
                >
                  <span className="block text-xs text-muted-foreground">
                    {t('checkout.deliveryTomorrow')}
                  </span>
                  <span className="block font-medium">
                    {formatStoreDate(language, dateOptions.tomorrow)}
                  </span>
                </button>
              </div>

              {selectedDateSlots.length === 0 ? (
                <p className="rounded-md border border-dashed border-border p-3 text-sm text-muted-foreground">
                  {deliveryDate === dateOptions.today
                    ? t('checkout.noDeliverySlotsToday')
                    : t('checkout.noDeliverySlots')}
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {selectedDateSlots.map((slot) => (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => setDeliveryTime(slot.time_of_day)}
                      aria-pressed={deliveryTime === slot.time_of_day}
                      className={cn(
                        'min-w-[84px] rounded-md border px-3 py-2 text-sm font-medium transition-colors',
                        deliveryTime === slot.time_of_day
                          ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                          : 'border-border hover:border-primary/40',
                      )}
                    >
                      {slot.time_of_day}
                    </button>
                  ))}
                </div>
              )}
            </div>
            </>
          )}
          <FieldError message={quoteError} />
        </section>

        <section className="surface-card space-y-2 p-5">
          <Label htmlFor="order-notes">{t('checkout.orderNotes')}</Label>
          <Textarea
            id="order-notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder={t('checkout.orderNotesPlaceholder')}
            maxLength={500}
            rows={3}
          />
        </section>

        <section className="surface-card space-y-3 p-5">
          <h2 className="text-base font-semibold">{t('checkout.paymentMethod')}</h2>
          <div className="flex items-start gap-2 rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-medium">Midtrans</p>
              <p className="text-muted-foreground">{t('checkout.paymentMethodDesc')}</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">{t('checkout.paymentNote')}</p>
        </section>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        <div className="surface-card space-y-4 p-5">
          <h2 className="text-base font-semibold">{t('checkout.summary')}</h2>

          <div className="space-y-2">
            <Label htmlFor="promo-code">{t('cart.promoCode')}</Label>
            <div className="flex gap-2">
              <Input
                id="promo-code"
                value={promoInput}
                onChange={(event) => setPromoInput(event.target.value.toUpperCase())}
                placeholder={t('cart.promoPlaceholder')}
                maxLength={32}
                disabled={Boolean(promoCode)}
                aria-invalid={Boolean(promoError)}
              />
              {promoCode ? (
                <Button type="button" variant="outline" onClick={() => void removePromo()}>
                  {t('cart.promoRemove')}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void applyPromo()}
                  isLoading={isApplying}
                >
                  <Ticket className="h-4 w-4" aria-hidden="true" />
                  {t('cart.promoApply')}
                </Button>
              )}
            </div>
            {promoCode ? (
              <p className="text-xs font-medium text-success">
                {t('cart.promoApplied', { code: promoCode })}
              </p>
            ) : null}
            <FieldError message={promoError} />
          </div>

          <dl className="space-y-2 border-t border-border pt-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">{t('common.subtotal')}</dt>
              <dd>{money(language, quote.subtotal)}</dd>
            </div>
            {quote.discountTotal > 0 ? (
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">{t('common.discount')}</dt>
                <dd className="text-success">-{money(language, quote.discountTotal)}</dd>
              </div>
            ) : null}
            <div className="flex items-start justify-between gap-3">
              <dt className="text-muted-foreground">
                {t('common.shipping')}
                {quote.shippingVehicleNameId || quote.shippingVehicleNameEn ? (
                  <span className="block text-xs">
                    {localized(
                      language,
                      quote.shippingVehicleNameId,
                      quote.shippingVehicleNameEn,
                    )}
                  </span>
                ) : null}
              </dt>
              <dd>
                {quote.shippingFee > 0 ? money(language, quote.shippingFee) : t('common.free')}
              </dd>
            </div>
            {scheduleLabel ? (
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted-foreground">{t('checkout.deliverySchedule')}</dt>
                <dd className="max-w-[60%] text-right text-xs font-medium">{scheduleLabel}</dd>
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-3 border-t border-border pt-2 text-base font-semibold">
              <dt>{t('common.total')}</dt>
              <dd className="text-primary">{money(language, quote.total)}</dd>
            </div>
          </dl>

          <Button
            type="button"
            size="lg"
            className="w-full"
            onClick={requestPlaceOrder}
            disabled={
              !addressId ||
              !hasItems ||
              !shippingVehicleId ||
              !deliveryEnabled ||
              !deliveryDate ||
              !deliveryTime ||
              isSubmitting ||
              isQuoting
            }
            isLoading={isSubmitting}
          >
            {isSubmitting ? t('checkout.placing') : t('checkout.placeOrder')}
          </Button>
          <p className="text-xs text-muted-foreground">{t('checkout.secureNote')}</p>
        </div>
      </aside>

      <OrderReviewDialog
        open={isConfirmOpen}
        onOpenChange={setIsConfirmOpen}
        address={selectedAddress}
        deliveryVehicle={
          selectedVehicle
            ? localized(language, selectedVehicle.name_id, selectedVehicle.name_en)
            : null
        }
        deliverySchedule={scheduleLabel}
        notes={notes.trim() ? notes.trim() : null}
        promoCode={promoCode ?? quote.promoCode}
        itemCount={itemCount}
        subtotal={quote.subtotal}
        discountTotal={quote.discountTotal}
        shippingFee={quote.shippingFee}
        total={quote.total}
        language={language}
        isSubmitting={isSubmitting}
        confirmLabel={t('checkout.confirmPay')}
        confirmBusyLabel={t('checkout.placing')}
        onConfirm={() => void submitOrder()}
      />
    </div>
  );
}

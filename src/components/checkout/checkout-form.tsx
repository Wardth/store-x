'use client';

import { MapPin, ShieldCheck, Ticket, Truck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/feedback';
import { FieldError, Input, Label, Textarea } from '@/components/ui/input';
import type { AppLanguage } from '@/i18n/config';
import { apiFetch, resolveApiError } from '@/lib/api-client';
import { emitCartUpdated } from '@/lib/cart-events';
import { localizedDescription } from '@/lib/localize';
import { localized, money } from '@/lib/localized';
import { formatPhoneInput } from '@/lib/phone';
import { cn } from '@/lib/utils';
import type { Address, QuoteResult, ShippingVehicle } from '@/types';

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
  language,
  hasItems,
}: {
  addresses: Address[];
  initialQuote: QuoteResult;
  shippingVehicles: ShippingVehicle[];
  language: AppLanguage;
  hasItems: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();

  const defaultAddressId =
    addresses.find((address) => address.is_default)?.id ?? addresses[0]?.id ?? '';
  const defaultVehicleId =
    initialQuote.shippingVehicleId ?? shippingVehicles[0]?.id ?? '';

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

  async function placeOrder() {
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
        }),
      });

      emitCartUpdated(0);
      toast.success(t('toast.orderCreated'));

      if (result.snapRedirectUrl) {
        window.location.href = result.snapRedirectUrl;
        return;
      }

      router.push(`/payment/${result.orderNumber}`);
    } catch (error) {
      toast.error(resolveApiError(error, t));
    } finally {
      setIsSubmitting(false);
    }
  }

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

          {shippingVehicles.length === 0 ? (
            <div className="space-y-1 rounded-md border border-dashed border-destructive/40 bg-destructive/5 p-4 text-sm">
              <p className="font-medium text-destructive">{t('checkout.noShipping')}</p>
              <p className="text-muted-foreground">{t('checkout.noShippingDesc')}</p>
            </div>
          ) : (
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
            <div className="flex items-center justify-between gap-3 border-t border-border pt-2 text-base font-semibold">
              <dt>{t('common.total')}</dt>
              <dd className="text-primary">{money(language, quote.total)}</dd>
            </div>
          </dl>

          <Button
            type="button"
            size="lg"
            className="w-full"
            onClick={() => void placeOrder()}
            disabled={!addressId || !hasItems || !shippingVehicleId || isSubmitting || isQuoting}
            isLoading={isSubmitting}
          >
            {isSubmitting ? t('checkout.placing') : t('checkout.placeOrder')}
          </Button>
          <p className="text-xs text-muted-foreground">{t('checkout.secureNote')}</p>
        </div>
      </aside>
    </div>
  );
}

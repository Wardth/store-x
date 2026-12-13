'use client';

import { Check, Copy, Ticket } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/feedback';
import type { AppLanguage } from '@/i18n/config';
import { localized, money } from '@/lib/localized';
import { formatDate } from '@/lib/utils';
import type { PromoCode } from '@/types';

function describeDiscount(promo: PromoCode, language: AppLanguage, t: (key: string, options?: Record<string, unknown>) => string): string {
  if (promo.discount_type === 'percentage') {
    return t('promo.discountPercentage', { value: promo.discount_value });
  }
  return t('promo.discountFixed', { amount: money(language, promo.discount_value) });
}

export function PromoCard({
  promo,
  language,
}: {
  promo: PromoCode;
  language: AppLanguage;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const description = localized(language, promo.description_id, promo.description_en);
  const scopeLabel =
    promo.scope === 'all'
      ? t('promo.scopeAll')
      : promo.scope === 'product'
        ? t('promo.scopeProduct')
        : t('promo.scopeCategory');

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(promo.code);
      setCopied(true);
      toast.success(t('toast.copied'));
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t('errors.generic'));
    }
  }

  return (
    <article className="surface-card flex h-full flex-col gap-3 p-5">
      <div className="flex items-start justify-between gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-md bg-primary/10 text-primary">
          <Ticket className="h-5 w-5" aria-hidden="true" />
        </span>
        <Badge variant="accent">{describeDiscount(promo, language, t)}</Badge>
      </div>

      <div className="space-y-1">
        <h3 className="text-base font-semibold">{promo.code}</h3>
        <p className="text-sm text-muted-foreground">{description || scopeLabel}</p>
      </div>

      <dl className="space-y-1 text-xs text-muted-foreground">
        <div className="flex items-center justify-between gap-2">
          <dt>{t('promo.minPurchase', { amount: money(language, promo.min_transaction) })}</dt>
          <dd>{scopeLabel}</dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt>{t('promo.validUntil', { date: formatDate(promo.ends_at, language) })}</dt>
          {promo.max_discount ? (
            <dd>{t('promo.maxDiscount', { amount: money(language, promo.max_discount) })}</dd>
          ) : null}
        </div>
      </dl>

      <Button
        type="button"
        variant="outline"
        size="sm"
        className="mt-auto w-full"
        onClick={handleCopy}
      >
        {copied ? (
          <Check className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Copy className="h-4 w-4" aria-hidden="true" />
        )}
        {copied ? t('common.copied') : t('common.copy')}
      </Button>
    </article>
  );
}

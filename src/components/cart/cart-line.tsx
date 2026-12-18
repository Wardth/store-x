'use client';

import { Loader2, Minus, Plus, Trash2 } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { apiFetch, resolveApiError } from '@/lib/api-client';
import { emitCartUpdated } from '@/lib/cart-events';
import type { AppLanguage } from '@/i18n/config';
import { localized, money } from '@/lib/localized';
import {
  getLineImage,
  getVariantMinOrder,
  getVariantPrice,
  maxVariantQuantity,
} from '@/lib/product';
import { cn } from '@/lib/utils';
import type { Cart, CartItem } from '@/types';

export function CartLine({ item, language }: { item: CartItem; language: AppLanguage }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);

  const { product, variant } = item;
  const name = localized(language, product.name_id, product.name_en);
  const variantName = variant ? localized(language, variant.name_id, variant.name_en) : null;
  const image = getLineImage(product, variant);
  const unitPrice = getVariantPrice(product, variant);
  const minOrder = getVariantMinOrder(product, variant);
  const stockCeiling = maxVariantQuantity(product, variant);
  const maxQuantity = Math.max(minOrder, stockCeiling);
  const lineTotal = unitPrice * item.quantity;
  const variantInactive = variant ? !variant.is_active : false;

  async function mutate(nextQuantity: number | null) {
    if (isPending) return;
    setIsPending(true);

    try {
      const cart =
        nextQuantity === null
          ? await apiFetch<Cart>('/api/cart', {
              method: 'DELETE',
              body: JSON.stringify({ itemId: item.id }),
            })
          : await apiFetch<Cart>('/api/cart', {
              method: 'PATCH',
              body: JSON.stringify({ itemId: item.id, quantity: nextQuantity }),
            });

      emitCartUpdated(cart.itemCount);
      toast.success(nextQuantity === null ? t('toast.removedFromCart') : t('toast.cartUpdated'));
      router.refresh();
    } catch (error) {
      toast.error(resolveApiError(error, t));
    } finally {
      setIsPending(false);
    }
  }

  return (
    <li className={cn('flex gap-4 py-4', isPending && 'opacity-60')}>
      <Link
        href={`/products/${product.slug}`}
        className="relative h-20 w-20 shrink-0 overflow-hidden rounded-md border border-border bg-muted"
      >
        {image ? (
          <Image src={image} alt={name} fill sizes="80px" className="object-cover" />
        ) : null}
      </Link>

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link
              href={`/products/${product.slug}`}
              className="line-clamp-2 text-sm font-medium hover:text-primary"
            >
              {name}
            </Link>
            {variantName ? (
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                {variant?.color_hex ? (
                  <span
                    aria-hidden="true"
                    className="h-3 w-3 rounded-full border border-border"
                    style={{ backgroundColor: variant.color_hex }}
                  />
                ) : null}
                <span>{variantName}</span>
                {variant ? <span aria-hidden="true">·</span> : null}
                {variant ? <span>{variant.sku}</span> : null}
              </p>
            ) : null}
            <p className="mt-0.5 text-xs text-muted-foreground">
              {money(language, unitPrice)} / {t(`units.${product.unit}`)}
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground hover:text-destructive"
            onClick={() => void mutate(null)}
            disabled={isPending}
            aria-label={t('cart.remove')}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center rounded-md border border-input">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-r-none"
              onClick={() => void mutate(item.quantity - 1)}
              disabled={isPending || item.quantity <= minOrder}
              aria-label={t('cart.decrease')}
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <span className="grid h-8 w-10 place-items-center border-x border-input text-sm">
              {isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                item.quantity
              )}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-l-none"
              onClick={() => void mutate(item.quantity + 1)}
              disabled={isPending || item.quantity >= maxQuantity}
              aria-label={t('cart.increase')}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>

          <p className="text-sm font-semibold">{money(language, lineTotal)}</p>
        </div>

        {variantInactive ? (
          <p className="text-xs text-destructive">{t('cart.variantUnavailable')}</p>
        ) : stockCeiling < item.quantity ? (
          <p className="text-xs text-destructive">{t('cart.stockAdjusted')}</p>
        ) : null}
      </div>
    </li>
  );
}

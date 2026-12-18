'use client';

import { Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AddToCartButton } from '@/components/catalog/add-to-cart-button';
import { Button } from '@/components/ui/button';

export function ProductPurchase({
  productId,
  variantId = null,
  stock,
  minOrder,
}: {
  productId: string;
  /** Selected colour option; omit for products sold without variants. */
  variantId?: string | null;
  stock: number;
  minOrder: number;
}) {
  const { t } = useTranslation();
  const lowerBound = Math.max(1, minOrder);
  const upperBound = Math.max(lowerBound, stock);
  const [quantity, setQuantity] = useState(lowerBound);

  const isOutOfStock = stock < lowerBound;

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <p className="text-sm font-medium">{t('common.quantity')}</p>
        <div className="flex items-center gap-3">
          <div className="inline-flex items-center rounded-md border border-input">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-10 w-10 rounded-r-none"
              onClick={() => setQuantity((current) => Math.max(lowerBound, current - 1))}
              disabled={isOutOfStock || quantity <= lowerBound}
              aria-label={t('common.quantity')}
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
            </Button>
            <input
              type="number"
              inputMode="numeric"
              className="h-10 w-16 border-x border-input bg-transparent text-center text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              value={quantity}
              min={lowerBound}
              max={upperBound}
              onChange={(event) => {
                const next = Number.parseInt(event.target.value, 10);
                if (Number.isNaN(next)) {
                  setQuantity(lowerBound);
                  return;
                }
                setQuantity(Math.min(upperBound, Math.max(lowerBound, next)));
              }}
              aria-label={t('common.quantity')}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-10 w-10 rounded-l-none"
              onClick={() => setQuantity((current) => Math.min(upperBound, current + 1))}
              disabled={isOutOfStock || quantity >= upperBound}
              aria-label={t('common.quantity')}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
          {minOrder > 1 ? (
            <p className="text-xs text-muted-foreground">
              {t('products.minOrder', { count: minOrder })}
            </p>
          ) : null}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <AddToCartButton
          productId={productId}
          variantId={variantId}
          stock={stock}
          minOrder={minOrder}
          quantity={quantity}
          size="lg"
        />
        <AddToCartButton
          productId={productId}
          variantId={variantId}
          stock={stock}
          minOrder={minOrder}
          quantity={quantity}
          label={t('products.buyNow')}
          variant="secondary"
          size="lg"
          redirectTo="/cart"
        />
      </div>
    </div>
  );
}

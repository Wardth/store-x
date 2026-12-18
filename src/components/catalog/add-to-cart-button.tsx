'use client';

import { Loader2, ShoppingCart } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { useSession } from '@/components/auth/session-provider';
import { Button, type ButtonProps } from '@/components/ui/button';
import { apiFetch, resolveApiError } from '@/lib/api-client';
import { emitCartUpdated } from '@/lib/cart-events';
import type { Cart } from '@/types';

interface AddToCartButtonProps {
  productId: string;
  /** Selected colour option; omit for products sold without variants. */
  variantId?: string | null;
  minOrder?: number;
  stock: number;
  quantity?: number;
  label?: string;
  size?: ButtonProps['size'];
  variant?: ButtonProps['variant'];
  className?: string;
  fullWidth?: boolean;
  /** Route pushed right after the line lands in the cart (e.g. "buy now"). */
  redirectTo?: string;
}

/** Adds a product to the server cart, opening the login modal when needed. */
export function AddToCartButton({
  productId,
  variantId = null,
  minOrder = 1,
  stock,
  quantity = 1,
  label,
  size = 'md',
  variant = 'default',
  className,
  fullWidth = false,
  redirectTo,
}: AddToCartButtonProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const { user, openLogin } = useSession();
  const [isAdding, setIsAdding] = useState(false);

  const lowerBound = Math.max(1, minOrder);
  const isOutOfStock = stock < lowerBound;

  async function handleClick() {
    if (!user) {
      openLogin();
      return;
    }
    if (isAdding) return;

    setIsAdding(true);
    try {
      const cart = await apiFetch<Cart>('/api/cart', {
        method: 'POST',
        body: JSON.stringify({
          productId,
          variantId: variantId ?? null,
          quantity: Math.max(quantity, lowerBound),
        }),
      });
      emitCartUpdated(cart.itemCount);
      toast.success(t('toast.addedToCart'));
      if (redirectTo) router.push(redirectTo);
    } catch (error) {
      toast.error(resolveApiError(error, t));
    } finally {
      setIsAdding(false);
    }
  }

  return (
    <Button
      type="button"
      size={size}
      variant={variant}
      className={fullWidth ? `w-full ${className ?? ''}` : className}
      onClick={handleClick}
      disabled={isOutOfStock || isAdding}
      aria-label={label ?? t('products.addToCart')}
    >
      {isAdding ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        <ShoppingCart className="h-4 w-4" aria-hidden="true" />
      )}
      {isOutOfStock ? t('products.outOfStock') : (label ?? t('products.addToCart'))}
    </Button>
  );
}

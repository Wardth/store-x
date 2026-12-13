'use client';

import { Loader2, ShoppingCart } from 'lucide-react';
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
  minOrder?: number;
  stock: number;
  quantity?: number;
  label?: string;
  size?: ButtonProps['size'];
  variant?: ButtonProps['variant'];
  className?: string;
  fullWidth?: boolean;
}

/** Adds a product to the server cart, opening the login modal when needed. */
export function AddToCartButton({
  productId,
  minOrder = 1,
  stock,
  quantity = 1,
  label,
  size = 'md',
  variant = 'default',
  className,
  fullWidth = false,
}: AddToCartButtonProps) {
  const { t } = useTranslation();
  const { user, openLogin } = useSession();
  const [isAdding, setIsAdding] = useState(false);

  const isOutOfStock = stock <= 0;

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
        body: JSON.stringify({ productId, quantity: Math.max(quantity, minOrder) }),
      });
      emitCartUpdated(cart.itemCount);
      toast.success(t('toast.addedToCart'));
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

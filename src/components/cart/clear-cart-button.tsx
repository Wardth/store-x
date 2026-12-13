'use client';

import { Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { apiFetch, resolveApiError } from '@/lib/api-client';
import { emitCartUpdated } from '@/lib/cart-events';
import type { Cart } from '@/types';

export function ClearCartButton() {
  const { t } = useTranslation();
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);

  async function handleClear() {
    if (isPending) return;
    setIsPending(true);

    try {
      const cart = await apiFetch<Cart>('/api/cart', {
        method: 'DELETE',
        body: JSON.stringify({ all: true }),
      });
      emitCartUpdated(cart.itemCount);
      toast.success(t('toast.removedFromCart'));
      router.refresh();
    } catch (error) {
      toast.error(resolveApiError(error, t));
    } finally {
      setIsPending(false);
    }
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="text-muted-foreground hover:text-destructive"
      onClick={() => void handleClear()}
      isLoading={isPending}
    >
      <Trash2 className="h-4 w-4" aria-hidden="true" />
      {t('cart.clear')}
    </Button>
  );
}

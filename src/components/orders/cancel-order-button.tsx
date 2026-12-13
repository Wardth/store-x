'use client';

import { XCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { apiFetch, resolveApiError } from '@/lib/api-client';
import type { Order } from '@/types';

/** Cancels an unpaid order (server restores the stock). */
export function CancelOrderButton({ orderNumber }: { orderNumber: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);

  async function handleCancel() {
    if (isPending) return;
    if (!window.confirm(t('orders.cancelConfirm'))) return;

    setIsPending(true);
    try {
      await apiFetch<Order>(`/api/orders/${orderNumber}/cancel`, { method: 'POST' });
      toast.success(t('orders.cancelSuccess'));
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
      variant="outline"
      size="sm"
      onClick={() => void handleCancel()}
      isLoading={isPending}
    >
      <XCircle className="h-4 w-4" aria-hidden="true" />
      {t('orders.cancelOrder')}
    </Button>
  );
}

'use client';

import { RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { apiFetch, resolveApiError } from '@/lib/api-client';

interface DemoCheckResponse {
  checks: number;
  paid: boolean;
  status: string;
  paymentStatus: string;
}

/** Re-runs the server page so a settled payment is picked up. */
export function RefreshPaymentButton({
  orderNumber,
  demoMode = false,
}: {
  orderNumber?: string;
  demoMode?: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isRefreshing, setIsRefreshing] = useState(false);

  async function refresh() {
    if (isRefreshing || isPending) return;
    setIsRefreshing(true);

    try {
      if (demoMode && orderNumber) {
        const result = await apiFetch<DemoCheckResponse>('/api/payments/demo/check', {
          method: 'POST',
          body: JSON.stringify({ orderNumber }),
        });

        if (result.paid) {
          toast.success(t('payment.demoPaid'));
        } else {
          toast.info(t('payment.demoCheckPending', { count: result.checks }));
        }
      }
    } catch (error) {
      toast.error(resolveApiError(error, t));
    } finally {
      startTransition(() => {
        router.refresh();
        setTimeout(() => setIsRefreshing(false), 800);
      });
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => void refresh()}
      isLoading={isRefreshing || isPending}
      className="w-full"
    >
      {isRefreshing || isPending ? null : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
      {t('payment.checkStatus')}
    </Button>
  );
}

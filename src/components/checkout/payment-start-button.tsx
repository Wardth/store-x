'use client';

import { CreditCard } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { apiFetch, resolveApiError } from '@/lib/api-client';

interface PayResponse {
  orderNumber: string;
  snapRedirectUrl: string;
}

/**
 * Payment page CTA for an order whose Snap token is not stored yet: asks the
 * server to (re)create it and redirects to the Midtrans payment page.
 */
export function PaymentStartButton({ orderNumber }: { orderNumber: string }) {
  const { t } = useTranslation();
  const [isLoading, setIsLoading] = useState(false);

  async function start() {
    if (isLoading) return;
    setIsLoading(true);

    try {
      const result = await apiFetch<PayResponse>(
        `/api/orders/${encodeURIComponent(orderNumber)}/pay`,
        { method: 'POST' },
      );
      window.location.href = result.snapRedirectUrl;
    } catch (error) {
      toast.error(resolveApiError(error, t));
      setIsLoading(false);
    }
  }

  return (
    <Button
      type="button"
      size="lg"
      className="w-full"
      onClick={() => void start()}
      isLoading={isLoading}
    >
      {isLoading ? null : <CreditCard className="h-4 w-4" aria-hidden="true" />}
      {t('payment.payNow')}
    </Button>
  );
}

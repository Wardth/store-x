'use client';

import { Download } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Button, type ButtonProps } from '@/components/ui/button';
import { normalizeLanguage } from '@/i18n/resources';
import { downloadOrderInvoicePdf } from '@/lib/order-pdf';
import type { Order } from '@/types';

/** Downloads the order invoice PDF in the active UI language. */
export function DownloadOrderPdfButton({
  order,
  variant = 'outline',
  size = 'md',
  className,
}: {
  order: Order;
  variant?: ButtonProps['variant'];
  size?: ButtonProps['size'];
  className?: string;
}) {
  const { t, i18n } = useTranslation();
  const [isGenerating, setIsGenerating] = useState(false);

  async function handleDownload() {
    if (isGenerating) return;
    setIsGenerating(true);

    try {
      const language = normalizeLanguage(i18n.resolvedLanguage ?? i18n.language);
      await downloadOrderInvoicePdf(order, language, t);
    } catch (error) {
      console.error('[pdf] failed to generate invoice:', error);
      toast.error(t('pdf.downloadFailed'));
    } finally {
      setIsGenerating(false);
    }
  }

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={className}
      onClick={() => void handleDownload()}
      isLoading={isGenerating}
    >
      <Download className="h-4 w-4" aria-hidden="true" />
      {t('pdf.download')}
    </Button>
  );
}

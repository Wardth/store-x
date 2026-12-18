import { storeConfig } from '@/config/store-config';
import type { AppLanguage } from '@/i18n/config';
import { formatDeliverySchedule } from '@/lib/delivery';
import { localized, money } from '@/lib/localized';
import { orderItemName } from '@/lib/order-display';
import { formatDate } from '@/lib/utils';
import type { Order } from '@/types';

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** jsPDF's built-in fonts cover WinAnsi; normalise typographic characters. */
function pdfText(value: string): string {
  return value
    .replace(/\u00a0/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...');
}

function paymentStatusLabel(order: Order, t: Translate): string {
  const key = order.payment_status.charAt(0).toUpperCase() + order.payment_status.slice(1);
  return t(`orders.pay${key}`);
}

/**
 * Builds and downloads a multi-language order invoice PDF.
 * Headline: store name + address. Footer: non-exchangeable/returnable notice.
 */
export async function downloadOrderInvoicePdf(
  order: Order,
  language: AppLanguage,
  t: Translate,
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const bottomReserve = 28;
  const rightX = pageWidth - margin;

  const TEXT: [number, number, number] = [31, 41, 55];
  const MUTED: [number, number, number] = [107, 114, 128];
  const PRIMARY: [number, number, number] = [226, 96, 10];
  const LINE: [number, number, number] = [229, 231, 235];

  let y = margin;

  const setText = (
    size: number,
    style: 'normal' | 'bold' = 'normal',
    color: [number, number, number] = TEXT,
  ) => {
    doc.setFontSize(size);
    doc.setFont('helvetica', style);
    doc.setTextColor(color[0], color[1], color[2]);
  };

  const ensureSpace = (height: number) => {
    if (y + height > pageHeight - bottomReserve) {
      doc.addPage();
      y = margin;
    }
  };

  // Header — store headline (name + address) on the left, invoice title on the right.
  setText(16, 'bold');
  doc.text(pdfText(storeConfig.name), margin, y + 5);
  y += 10;

  setText(9, 'normal', MUTED);
  const addressLines = doc.splitTextToSize(pdfText(storeConfig.address), contentWidth * 0.62);
  doc.text(addressLines, margin, y);
  y += addressLines.length * 4.2 + 1;

  const contactParts = [
    storeConfig.phone ? `${t('footer.contactTitle')}: ${storeConfig.phone}` : '',
    storeConfig.whatsappDisplay ? `WhatsApp: ${storeConfig.whatsappDisplay}` : '',
    storeConfig.email,
  ].filter(Boolean);
  if (contactParts.length > 0) {
    doc.text(pdfText(contactParts.join(' · ')), margin, y);
    y += 4.5;
  }

  setText(18, 'bold', PRIMARY);
  doc.text(pdfText(t('pdf.invoiceTitle')), rightX, margin + 5, { align: 'right' });
  setText(10, 'bold');
  doc.text(pdfText(order.order_number), rightX, margin + 12, { align: 'right' });
  setText(8.5, 'normal', MUTED);
  doc.text(
    pdfText(`${t('pdf.orderDate')}: ${formatDate(order.created_at, language, true)}`),
    rightX,
    margin + 18,
    { align: 'right' },
  );

  y = Math.max(y, margin + 22);
  doc.setDrawColor(PRIMARY[0], PRIMARY[1], PRIMARY[2]);
  doc.setLineWidth(0.6);
  doc.line(margin, y, rightX, y);
  y += 7;

  // Recipient + order/delivery details in two columns.
  const leftWidth = 104;
  const rightColX = margin + 112;
  const rightColWidth = contentWidth - 112;
  const startY = y;

  setText(8.5, 'bold', MUTED);
  doc.text(pdfText(t('pdf.billTo')), margin, y);
  y += 5;

  const address = order.shipping_address;
  setText(10, 'bold');
  const nameLines = doc.splitTextToSize(pdfText(address.recipient_name), leftWidth);
  doc.text(nameLines, margin, y);
  y += nameLines.length * 4.4;

  setText(9, 'normal', MUTED);
  doc.text(pdfText(address.phone), margin, y);
  y += 4.4;

  const fullAddress = [
    address.detail,
    `${address.district}, ${address.city}, ${address.province} ${address.postal_code}`,
  ].join(', ');
  setText(9, 'normal');
  const addressBody = doc.splitTextToSize(pdfText(fullAddress), leftWidth);
  doc.text(addressBody, margin, y);
  y += addressBody.length * 4.2;
  const leftBottom = y;

  let rightY = startY;
  const detailRow = (label: string, value: string, boldValue = false) => {
    setText(8.5, 'normal', MUTED);
    doc.text(pdfText(label), rightColX, rightY);
    setText(8.5, boldValue ? 'bold' : 'normal');
    const valueLines = doc.splitTextToSize(pdfText(value), rightColWidth);
    doc.text(valueLines, rightColX, rightY + 4.2);
    rightY += 4.2 + valueLines.length * 4;
  };

  detailRow(t('pdf.paymentStatus'), paymentStatusLabel(order, t), true);
  const vehicleName = localized(
    language,
    order.shipping_vehicle_name_id,
    order.shipping_vehicle_name_en,
  );
  if (vehicleName) detailRow(t('pdf.vehicle'), vehicleName);
  const schedule = formatDeliverySchedule(language, order.delivery_date, order.delivery_time);
  if (schedule) detailRow(t('pdf.deliverySchedule'), schedule, true);
  const rightBottom = rightY;

  y = Math.max(leftBottom, rightBottom) + 4;

  if (order.notes) {
    setText(8.5, 'bold', MUTED);
    doc.text(pdfText(t('pdf.notes')), margin, y);
    y += 4.2;
    setText(9, 'normal');
    const noteLines = doc.splitTextToSize(pdfText(order.notes), contentWidth);
    doc.text(noteLines, margin, y);
    y += noteLines.length * 4.2 + 2;
  }

  // Items table.
  const xNo = margin;
  const xName = margin + 9;
  const xQty = margin + 92;
  const xPrice = margin + 132;
  const xSubtotal = rightX;
  const nameWidth = 78;

  const drawTableHeader = () => {
    doc.setFillColor(245, 245, 246);
    doc.rect(margin, y - 1, contentWidth, 7, 'F');
    setText(8.5, 'bold', MUTED);
    doc.text('#', xNo, y + 4);
    doc.text(pdfText(t('pdf.item')), xName, y + 4);
    doc.text(pdfText(t('pdf.qty')), xQty, y + 4, { align: 'right' });
    doc.text(pdfText(t('pdf.unitPrice')), xPrice, y + 4, { align: 'right' });
    doc.text(pdfText(t('pdf.lineTotal')), xSubtotal, y + 4, { align: 'right' });
    y += 10;
  };

  ensureSpace(18);
  drawTableHeader();

  const items = order.order_items ?? [];
  items.forEach((item, index) => {
    const nameLines = doc.splitTextToSize(pdfText(orderItemName(item)), nameWidth);
    const rowHeight = Math.max(7, nameLines.length * 4.2 + 3);

    if (y + rowHeight > pageHeight - bottomReserve) {
      doc.addPage();
      y = margin;
      drawTableHeader();
    }

    const baseline = y + 3.5;
    setText(8.5, 'normal');
    doc.text(String(index + 1), xNo, baseline);
    doc.text(nameLines, xName, baseline);
    doc.text(`${item.quantity} ${t(`units.${item.unit}`)}`, xQty, baseline, { align: 'right' });
    doc.text(pdfText(money(language, item.unit_price)), xPrice, baseline, { align: 'right' });
    doc.text(pdfText(money(language, item.subtotal)), xSubtotal, baseline, { align: 'right' });
    y += rowHeight;

    doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
    doc.setLineWidth(0.2);
    doc.line(margin, y - 1, rightX, y - 1);
  });

  // Totals block.
  y += 5;
  ensureSpace(46);
  const totalsLabelX = rightX - 82;
  const drawTotalRow = (
    label: string,
    value: string,
    options: { bold?: boolean; color?: [number, number, number]; size?: number } = {},
  ) => {
    setText(options.size ?? 9.5, options.bold ? 'bold' : 'normal', options.color ?? TEXT);
    doc.text(pdfText(label), totalsLabelX, y);
    doc.text(pdfText(value), rightX, y, { align: 'right' });
    y += options.bold ? 7 : 5.6;
  };

  drawTotalRow(t('common.subtotal'), money(language, order.subtotal));
  if (order.discount_total > 0 || order.promo_code) {
    const promoLabel = order.promo_code
      ? `${t('common.discount')} (${order.promo_code})`
      : t('common.discount');
    drawTotalRow(promoLabel, `-${money(language, order.discount_total)}`, {
      color: [21, 128, 61],
    });
  }
  drawTotalRow(
    t('common.shipping'),
    order.shipping_fee > 0 ? money(language, order.shipping_fee) : t('common.free'),
  );

  doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
  doc.line(totalsLabelX, y - 2, rightX, y - 2);
  y += 3;
  drawTotalRow(t('common.total'), money(language, order.total), {
    bold: true,
    color: PRIMARY,
    size: 12,
  });

  setText(8, 'normal', MUTED);
  doc.text(
    pdfText(`${order.order_number} · ${formatDate(order.created_at, language, true)}`),
    margin,
    pageHeight - bottomReserve - 4,
  );

  // Footer disclaimer on every page.
  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page += 1) {
    doc.setPage(page);
    const footerY = pageHeight - 17;

    doc.setDrawColor(PRIMARY[0], PRIMARY[1], PRIMARY[2]);
    doc.setLineWidth(0.4);
    doc.line(margin, footerY - 7, rightX, footerY - 7);

    setText(8.5, 'bold');
    const disclaimerLines = doc.splitTextToSize(
      pdfText(t('pdf.returnPolicy')),
      contentWidth - 4,
    );
    doc.text(disclaimerLines, pageWidth / 2, footerY, { align: 'center' });

    setText(7.5, 'normal', MUTED);
    doc.text(
      pdfText(`${storeConfig.name} · ${page}/${totalPages}`),
      pageWidth / 2,
      footerY + 5,
      { align: 'center' },
    );
  }

  doc.save(`Invoice-${order.order_number}.pdf`);
}

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { AdminProductDetailManager } from '@/components/admin/product-detail-manager';
import { isOwner } from '@/lib/admin';
import { getRequestLanguage } from '@/lib/language';
import { getSession } from '@/lib/session';
import {
  supportsProductMerchandising,
  supportsProductVariants,
  supportsVariantDetails,
} from '@/lib/variant-schema';
import { getAdminProduct } from '@/services/admin.service';
import { getCategories } from '@/services/catalog.service';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Kelola Produk',
  robots: { index: false, follow: false },
};

export default async function AdminProductDetailPage({ params }: { params: { id: string } }) {
  const session = await getSession();
  // The layout renders the login/permission gate; never fetch data for guests.
  if (!session || !isOwner(session.user)) return null;

  const language = getRequestLanguage();
  const [product, categories, variantsAvailable, merchandisingAvailable, variantDetailsAvailable] =
    await Promise.all([
      getAdminProduct(params.id),
      getCategories(),
      supportsProductVariants(),
      supportsProductMerchandising(),
      supportsVariantDetails(),
    ]);

  if (!product) notFound();

  return (
    <AdminProductDetailManager
      product={product}
      categories={categories}
      language={language}
      variantsAvailable={variantsAvailable}
      merchandisingAvailable={merchandisingAvailable}
      variantDetailsAvailable={variantDetailsAvailable}
    />
  );
}

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { ProductDetail } from '@/components/catalog/product-detail';
import { ProductGrid } from '@/components/catalog/product-grid';
import { getServerT } from '@/i18n/server';
import { getRequestLanguage } from '@/lib/language';
import { localized } from '@/lib/localized';
import { getProductImages } from '@/lib/product';
import { getProductBySlug, getRelatedProducts } from '@/services/catalog.service';

export const dynamic = 'force-dynamic';

interface ProductDetailPageProps {
  params: { slug: string };
}

export async function generateMetadata({ params }: ProductDetailPageProps): Promise<Metadata> {
  const product = await getProductBySlug(params.slug);
  if (!product) return { title: 'Produk tidak ditemukan' };

  return {
    title: product.name_id,
    description: product.description_id?.slice(0, 150) ?? product.name_id,
    openGraph: { title: product.name_id, images: getProductImages(product).map((image) => image.url) },
  };
}

export default async function ProductDetailPage({ params }: ProductDetailPageProps) {
  const language = getRequestLanguage();
  const t = getServerT(language);

  const product = await getProductBySlug(params.slug);
  if (!product) notFound();

  const related = await getRelatedProducts(product.category_id, product.id, 4);

  const description = localized(language, product.description_id, product.description_en);
  const categoryName = product.category
    ? localized(language, product.category.name_id, product.category.name_en)
    : null;

  return (
    <div className="container space-y-12 py-8">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
        <Link href="/" className="hover:text-primary">
          {t('products.breadcrumbHome')}
        </Link>
        <span aria-hidden="true">/</span>
        <Link href="/products" className="hover:text-primary">
          {t('products.breadcrumbProducts')}
        </Link>
        {product.category ? (
          <>
            <span aria-hidden="true">/</span>
            <Link href={`/products?category=${product.category.slug}`} className="hover:text-primary">
              {categoryName}
            </Link>
          </>
        ) : null}
      </nav>

      {/* Keyed by product id so gallery/variant state resets between products. */}
      <ProductDetail key={product.id} product={product} language={language} />

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="surface-card space-y-3 p-6">
          <h2 className="text-lg font-semibold">{t('products.description')}</h2>
          <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
            {description || t('products.noDescription')}
          </p>
        </div>

        <div className="surface-card space-y-3 p-6">
          <h2 className="text-lg font-semibold">{t('products.specifications')}</h2>
          <dl className="divide-y divide-border text-sm">
            <div className="flex items-center justify-between gap-4 py-2">
              <dt className="text-muted-foreground">{t('products.sku')}</dt>
              <dd className="font-medium">{product.sku}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2">
              <dt className="text-muted-foreground">{t('products.brandLabel')}</dt>
              <dd className="font-medium">{product.brand ?? '—'}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2">
              <dt className="text-muted-foreground">{t('products.categoryLabel')}</dt>
              <dd className="font-medium">{categoryName ?? '—'}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2">
              <dt className="text-muted-foreground">{t('products.unitLabel')}</dt>
              <dd className="font-medium">{t(`units.${product.unit}`)}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2">
              <dt className="text-muted-foreground">{t('products.minOrderLabel')}</dt>
              <dd className="font-medium">
                {product.min_order} {t(`units.${product.unit}`)}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {related.length > 0 ? (
        <section className="space-y-6">
          <div className="space-y-1.5">
            <h2 className="text-2xl font-semibold tracking-tight">{t('products.relatedTitle')}</h2>
            <p className="text-sm text-muted-foreground">{t('products.relatedSubtitle')}</p>
          </div>
          <ProductGrid products={related} language={language} />
        </section>
      ) : null}
    </div>
  );
}

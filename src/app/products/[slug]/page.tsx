import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { ProductGallery } from '@/components/catalog/product-gallery';
import { ProductGrid } from '@/components/catalog/product-grid';
import { ProductPurchase } from '@/components/catalog/product-purchase';
import { Badge } from '@/components/ui/feedback';
import { getServerT } from '@/i18n/server';
import { getRequestLanguage } from '@/lib/language';
import { localized, money } from '@/lib/localized';
import { getProductImages } from '@/lib/product';
import { formatNumber } from '@/lib/utils';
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

  const name = localized(language, product.name_id, product.name_en);
  const description = localized(language, product.description_id, product.description_en);
  const categoryName = product.category
    ? localized(language, product.category.name_id, product.category.name_en)
    : null;
  const images = getProductImages(product).map((image) => ({
    id: image.id,
    url: image.url,
    alt: image.alt || name,
  }));

  const isOutOfStock = product.stock <= 0;
  const lowStock = product.stock > 0 && product.stock <= 10;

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

      <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
        <ProductGallery images={images} name={name} />

        <div className="space-y-6">
          <div className="space-y-3">
            {product.brand ? (
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {product.brand}
              </p>
            ) : null}
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{name}</h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>{t('products.sku')}: {product.sku}</span>
              {categoryName ? <span aria-hidden="true">•</span> : null}
              {categoryName ? <span>{categoryName}</span> : null}
              <span aria-hidden="true">•</span>
              <span>{t('products.soldCount', { count: product.sold_count })}</span>
            </div>
          </div>

          <div className="space-y-2 rounded-lg border border-border bg-card p-5">
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="text-3xl font-semibold text-primary">{money(language, product.price)}</span>
              <span className="text-sm text-muted-foreground">/ {t(`units.${product.unit}`)}</span>
              {product.compare_at_price && product.compare_at_price > product.price ? (
                <span className="text-sm text-muted-foreground line-through">
                  {money(language, product.compare_at_price)}
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isOutOfStock ? (
                <Badge variant="destructive">{t('products.outOfStock')}</Badge>
              ) : lowStock ? (
                <Badge variant="warning">{t('products.onlyLeft', { count: product.stock })}</Badge>
              ) : (
                <Badge variant="success">{t('products.inStock')}</Badge>
              )}
              <span className="text-xs text-muted-foreground">
                {t('products.stockLabel')}: {formatNumber(product.stock, language)} {t(`units.${product.unit}`)}
              </span>
            </div>
            {product.min_order > 1 ? (
              <p className="text-xs text-muted-foreground">
                {t('products.minOrder', { count: product.min_order })}
              </p>
            ) : null}
          </div>

          <ProductPurchase
            productId={product.id}
            stock={product.stock}
            minOrder={product.min_order}
          />

          <div className="space-y-1.5 rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
            <p className="font-medium text-foreground">{t('products.paymentNoteTitle')}</p>
            <p>{t('products.paymentNoteDesc')}</p>
          </div>
        </div>
      </div>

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

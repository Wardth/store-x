'use client';

import { Package, Plus, Search } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AdminProductCreateForm } from '@/components/admin/product-create-form';
import { Button } from '@/components/ui/button';
import { Badge, EmptyState } from '@/components/ui/feedback';
import { Input, Select } from '@/components/ui/input';
import type { AppLanguage } from '@/i18n/config';
import { localized, money } from '@/lib/localized';
import {
  getProductCardPricing,
  getPrimaryImage,
  getVariantPrimaryImage,
} from '@/lib/product';
import { calculateDiscountPercent, formatNumber } from '@/lib/utils';
import type { Category, Product } from '@/types';

function lowStockThreshold(product: Product): number {
  return product.low_stock_threshold ?? 10;
}

function isProductVisible(product: Product): boolean {
  return product.is_visible !== false;
}

/** Cover photo: main product photo first, then the first active variant photo. */
function productCover(product: Product): string | null {
  const main = getPrimaryImage(product);
  if (main) return main;
  for (const variant of product.product_variants ?? []) {
    if (!variant.is_active) continue;
    const image = getVariantPrimaryImage(variant);
    if (image) return image;
  }
  return null;
}

export function AdminProductManager({
  initialProducts,
  categories,
  language,
  variantsAvailable,
  merchandisingAvailable,
}: {
  initialProducts: Product[];
  categories: Category[];
  language: AppLanguage;
  /**
   * False until migration 0008 is applied. The variant controls always render
   * (the owner must be able to see them); this only drives the setup warning.
   */
  variantsAvailable: boolean;
  /** False until migration 0009 is applied: the website-visibility badge stays hidden. */
  merchandisingAvailable: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();

  const [products, setProducts] = useState(initialProducts);
  const [showCreate, setShowCreate] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  // Categories created inline from the product form join this list at once, so
  // the filter below shows them without waiting for a page refresh.
  const [categoryOptions, setCategoryOptions] = useState(categories);

  function handleCategoryCreated(category: Category) {
    setCategoryOptions((current) =>
      current.some((item) => item.id === category.id) ? current : [...current, category],
    );
    router.refresh();
  }

  const visibleProducts = useMemo(() => {
    const term = search.trim().toLowerCase();
    const words = term.split(/\s+/).filter(Boolean);

    return products.filter((product) => {
      if (categoryFilter !== '' && product.category_id !== categoryFilter) return false;
      if (words.length === 0) return true;

      const haystack = [
        product.name_id,
        product.name_en,
        product.sku,
        product.brand ?? '',
        product.material_type ?? '',
        product.category ? `${product.category.name_id} ${product.category.name_en}` : '',
      ]
        .join(' ')
        .toLowerCase();

      return words.every((word) => haystack.includes(word));
    });
  }, [categoryFilter, products, search]);

  const lowStockCount = products.filter(
    (product) => product.stock <= lowStockThreshold(product),
  ).length;

  function handleCreated(product: Product) {
    setProducts((current) => {
      const others = current.filter((item) => item.id !== product.id);
      return [...others, product].sort((a, b) => a.name_id.localeCompare(b.name_id));
    });
    router.refresh();
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">{t('admin.productsTitle')}</h2>
          <p className="text-sm text-muted-foreground">{t('admin.productsDesc')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{t('admin.productCount', { count: products.length })}</Badge>
          <Badge variant={lowStockCount > 0 ? 'warning' : 'success'}>
            {t('admin.lowStockCount', { count: lowStockCount })}
          </Badge>
          <Button type="button" size="sm" onClick={() => setShowCreate((open) => !open)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('admin.addProduct')}
          </Button>
        </div>
      </div>

      {!variantsAvailable ? (
        <p
          role="status"
          className="rounded-lg border border-warning/60 bg-warning/10 p-3 text-xs text-foreground"
        >
          {t('admin.variantSchemaWarning')}
        </p>
      ) : null}

      {showCreate ? (
        <AdminProductCreateForm
          categories={categoryOptions}
          language={language}
          onCreated={handleCreated}
          onCancel={() => setShowCreate(false)}
          onCategoryCreated={handleCategoryCreated}
        />
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full sm:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('admin.searchProducts')}
            aria-label={t('admin.searchProducts')}
            className="pl-9"
          />
        </div>
        <div className="w-full sm:max-w-xs">
          <Select
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
            aria-label={t('products.category')}
          >
            <option value="">{t('products.allCategories')}</option>
            {categoryOptions.map((category) => (
              <option key={category.id} value={category.id}>
                {localized(language, category.name_id, category.name_en)}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {visibleProducts.length === 0 ? (
        <EmptyState title={t('admin.noProducts')} description={t('admin.noProductsDesc')} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visibleProducts.map((product, index) => {
            const cover = productCover(product);
            const pricing = getProductCardPricing(product);
            const discount = pricing.hasRange
              ? 0
              : calculateDiscountPercent(pricing.price, pricing.compareAtPrice);
            const variantCount = product.product_variants?.length ?? 0;
            const isVisible = isProductVisible(product);
            const categoryName = product.category
              ? localized(language, product.category.name_id, product.category.name_en)
              : null;
            const lowStock = product.stock <= lowStockThreshold(product);

            return (
              <Link
                key={product.id}
                href={`/admin/products/${product.id}`}
                aria-label={`${t('admin.manageProduct')} ${product.name_id}`}
                className="group flex h-full flex-col overflow-hidden rounded-lg border border-border bg-card shadow-soft transition-shadow hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <div className="relative aspect-square overflow-hidden bg-muted">
                  {cover ? (
                    <Image
                      src={cover}
                      alt={product.name_id}
                      fill
                      priority={index < 4}
                      decoding="async"
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                      className="object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <span className="grid h-full w-full place-items-center text-muted-foreground">
                      <Package className="h-10 w-10" aria-hidden="true" />
                    </span>
                  )}

                  {discount > 0 ? (
                    <span className="absolute left-2 top-2">
                      <Badge variant="destructive">
                        {t('products.discountBadge', { percent: discount })}
                      </Badge>
                    </span>
                  ) : null}

                  <div className="absolute right-2 top-2 flex flex-col items-end gap-1">
                    {product.is_active ? null : (
                      <Badge variant="secondary">{t('admin.inactive')}</Badge>
                    )}
                    {merchandisingAvailable && !isVisible ? (
                      <Badge variant="warning">{t('admin.hiddenLabel')}</Badge>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-1 flex-col gap-1.5 p-4">
                  {product.brand ? (
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      {product.brand}
                    </p>
                  ) : null}
                  <h3 className="line-clamp-2 text-sm font-semibold leading-snug">
                    {localized(language, product.name_id, product.name_en)}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {product.sku}
                    {categoryName ? ` · ${categoryName}` : ''}
                  </p>

                  <div className="mt-auto space-y-1.5 pt-2">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-base font-semibold text-primary">
                        {pricing.hasRange ? `${t('products.priceFrom')} ` : ''}
                        {money(language, pricing.price)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        / {t(`units.${product.price_unit ?? product.unit}`)}
                      </span>
                      {discount > 0 && pricing.compareAtPrice ? (
                        <span className="text-xs text-muted-foreground line-through">
                          {money(language, pricing.compareAtPrice)}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="text-muted-foreground">
                        {t('admin.stock')}: {formatNumber(product.stock, language)}
                      </span>
                      {lowStock ? (
                        <Badge variant="warning">{t('admin.lowStock')}</Badge>
                      ) : null}
                    </div>

                    {variantCount > 0 ? (
                      <p className="text-xs text-muted-foreground">
                        {t('admin.variantCount', { count: variantCount })}
                      </p>
                    ) : null}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}


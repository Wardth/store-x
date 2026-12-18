'use client';

import { Package } from 'lucide-react';
import Image from 'next/image';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ProductGallery } from '@/components/catalog/product-gallery';
import { ProductPurchase } from '@/components/catalog/product-purchase';
import { Badge } from '@/components/ui/feedback';
import type { AppLanguage } from '@/i18n/config';
import { localized, money } from '@/lib/localized';
import {
  getActiveVariants,
  getGalleryImages,
  getPrimaryImage,
  getVariantComparePrice,
  getVariantDescription,
  getVariantMinOrder,
  getVariantPrice,
  getVariantPrimaryImage,
  isProductPurchasable,
  isVariantPurchasable,
  maxVariantQuantity,
} from '@/lib/product';
import { cn, formatNumber } from '@/lib/utils';
import type { Product } from '@/types';

interface ProductDetailProps {
  product: Product;
  language: AppLanguage;
}

/**
 * Gallery + purchase panel for the product page.
 * Owns the selected variant so the gallery, name, price, compare price, stock
 * and minimum order always describe the same variant.
 */
export function ProductDetail({ product, language }: ProductDetailProps) {
  const { t } = useTranslation();
  const variants = useMemo(() => getActiveVariants(product), [product]);
  const [selectedId, setSelectedId] = useState<string | null>(variants[0]?.id ?? null);
  const selected = variants.find((variant) => variant.id === selectedId) ?? variants[0] ?? null;

  const productName = localized(language, product.name_id, product.name_en);
  const name = selected ? localized(language, selected.name_id, selected.name_en) : productName;
  const categoryName = product.category
    ? localized(language, product.category.name_id, product.category.name_en)
    : null;
  const images = getGalleryImages(product, selected).map((image) => ({
    id: image.id,
    url: image.url,
    alt: image.alt || name,
  }));

  const price = getVariantPrice(product, selected);
  const compareAtPrice = getVariantComparePrice(product, selected);
  const showCompare = compareAtPrice !== null && compareAtPrice > price;
  const stock = selected ? maxVariantQuantity(product, selected) : Math.max(0, product.stock);
  const minOrder = getVariantMinOrder(product, selected);
  const purchasable = selected
    ? isVariantPurchasable(product, selected)
    : isProductPurchasable(product);
  const isOutOfStock = !purchasable;
  const lowStock = stock > 0 && stock <= (product.low_stock_threshold ?? 10);
  const sku = selected?.sku ?? product.sku;
  const selectedLabel = selected ? localized(language, selected.name_id, selected.name_en) : null;
  const variantDescription = getVariantDescription(selected);
  const priceUnit = product.price_unit ?? product.unit;
  const stockUnit = product.stock_unit ?? product.unit;
  const productThumb = getPrimaryImage(product);

  return (
    <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
      <ProductGallery images={images} name={name} outOfStock={isOutOfStock} />

      <div className="space-y-6">
        <div className="space-y-2">
          {/* Store identity stays constant across products and variants. */}
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-primary">
            {t('products.storeName')}
          </p>
          {product.brand ? (
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {product.brand}
            </p>
          ) : null}
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{name}</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>
              {t('products.sku')}: {sku}
            </span>
            {categoryName ? <span aria-hidden="true">•</span> : null}
            {categoryName ? <span>{categoryName}</span> : null}
            <span aria-hidden="true">•</span>
            <span>{t('products.soldCount', { count: product.sold_count })}</span>
          </div>
        </div>

        <div className="space-y-2 rounded-lg border border-border bg-card p-5">
          <div className="flex flex-wrap items-baseline gap-3">
            <span className="text-3xl font-semibold text-primary">{money(language, price)}</span>
            <span className="text-sm text-muted-foreground">/ {t(`units.${priceUnit}`)}</span>
            {showCompare && compareAtPrice !== null ? (
              <span className="text-sm text-muted-foreground line-through">
                {money(language, compareAtPrice)}
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isOutOfStock ? (
              <Badge variant="destructive">{t('products.outOfStock')}</Badge>
            ) : lowStock ? (
              <Badge variant="warning">{t('products.onlyLeft', { count: stock })}</Badge>
            ) : (
              <Badge variant="success">{t('products.inStock')}</Badge>
            )}
            <span className="text-xs text-muted-foreground">
              {t('products.stockLabel')}: {formatNumber(stock, language)}{' '}
              {t(`units.${stockUnit}`)}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            {t('products.minOrder', { count: minOrder })}
          </p>
        </div>

        {variants.length > 0 && selected ? (
          <fieldset className="space-y-3">
            <legend className="text-sm font-medium">
              {t('products.colorLabel')}:
              {selectedLabel ? (
                <span className="ml-2 font-normal text-muted-foreground">{selectedLabel}</span>
              ) : null}
            </legend>
            <div className="flex flex-wrap gap-2.5">
              {variants.map((variant) => {
                const label = localized(language, variant.name_id, variant.name_en);
                const isActive = variant.id === selected.id;
                const available = isVariantPurchasable(product, variant);
                // Every variant shows its own photo; falls back to the product
                // photo (or the colour swatch) only when the variant has none.
                const thumb = getVariantPrimaryImage(variant) ?? productThumb;
                return (
                  <button
                    key={variant.id}
                    type="button"
                    onClick={() => setSelectedId(variant.id)}
                    aria-pressed={isActive}
                    title={available ? label : `${label} · ${t('products.outOfStock')}`}
                    className={cn(
                      'flex w-24 flex-col items-center gap-1.5 rounded-md border-2 p-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                      isActive
                        ? 'border-foreground font-semibold text-foreground'
                        : 'border-border text-muted-foreground hover:border-foreground/50 hover:text-foreground',
                      !available && 'opacity-60',
                    )}
                  >
                    <span className="relative block h-16 w-16 overflow-hidden rounded bg-muted">
                      {thumb ? (
                        <Image
                          src={thumb}
                          alt={label}
                          fill
                          sizes="64px"
                          loading="eager"
                          className="object-cover"
                        />
                      ) : variant.color_hex ? (
                        <span
                          aria-hidden="true"
                          className="absolute inset-0"
                          style={{ backgroundColor: variant.color_hex }}
                        />
                      ) : (
                        <span className="absolute inset-0 grid place-items-center text-muted-foreground">
                          <Package className="h-6 w-6" aria-hidden="true" />
                        </span>
                      )}
                      {!available ? (
                        <span aria-hidden="true" className="absolute inset-0 bg-background/60" />
                      ) : null}
                    </span>
                    <span className="w-full truncate text-center">{label}</span>
                  </button>
                );
              })}
            </div>
            {variantDescription ? (
              <p className="whitespace-pre-line text-xs leading-relaxed text-muted-foreground">
                {variantDescription}
              </p>
            ) : null}
          </fieldset>
        ) : null}

        <ProductPurchase
          key={selected?.id ?? 'single'}
          productId={product.id}
          variantId={selected?.id ?? null}
          stock={stock}
          minOrder={minOrder}
        />
      </div>
    </div>
  );
}


'use client';

import { Package } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ProductGallery } from '@/components/catalog/product-gallery';
import { ProductPurchase } from '@/components/catalog/product-purchase';
import { Badge } from '@/components/ui/feedback';
import type { AppLanguage } from '@/i18n/config';
import { localized, money } from '@/lib/localized';
import {
  getActiveVariants,
  getGallerySlides,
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
import type { Product, ProductVariant } from '@/types';

interface ProductDetailProps {
  product: Product;
  language: AppLanguage;
}

/**
 * Gallery + purchase panel for the product page.
 * Opens on the main product (its own photos, name, price and stock) and lets
 * buyers select a variant by swiping the gallery to that variant's photo.
 */
export function ProductDetail({ product, language }: ProductDetailProps) {
  const { t } = useTranslation();
  const variants = useMemo(() => getActiveVariants(product), [product]);
  const slides = useMemo(() => getGallerySlides(product), [product]);
  // The first slide decides the initial view: the main product when it has its
  // own photos, otherwise the first variant that does.
  const [activeImageId, setActiveImageId] = useState(slides[0]?.id ?? '');
  const [selectedId, setSelectedId] = useState<string | null>(slides[0]?.variantId ?? null);
  const selected = selectedId
    ? (variants.find((variant) => variant.id === selectedId) ?? null)
    : null;

  // Snap back to the first photo when refreshed product data drops the active one.
  useEffect(() => {
    if (slides.length === 0) {
      if (activeImageId !== '') setActiveImageId('');
      if (selectedId !== null) setSelectedId(null);
      return;
    }
    if (!slides.some((slide) => slide.id === activeImageId)) {
      const first = slides[0];
      setActiveImageId(first.id);
      setSelectedId(first.variantId);
    }
  }, [activeImageId, selectedId, slides]);

  const productName = localized(language, product.name_id, product.name_en);
  const name = selected ? localized(language, selected.name_id, selected.name_en) : productName;
  const categoryName = product.category
    ? localized(language, product.category.name_id, product.category.name_en)
    : null;
  const images = slides.map((slide) => ({
    id: slide.id,
    url: slide.url,
    alt: slide.alt || productName,
    variantId: slide.variantId,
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
  // Variants with their own photo are reachable by swiping the gallery; the
  // picker only appears when a variant still has no photo uploaded.
  const showVariantPicker =
    variants.length > 0 && variants.some((variant) => !getVariantPrimaryImage(variant));
  const activeOptionId = selected?.id ?? null;

  const pickerOptions: {
    variant: ProductVariant | null;
    label: string;
    thumb: string | null;
    colorHex: string | null;
    available: boolean;
  }[] = [
    {
      variant: null,
      label: t('products.mainVariant'),
      thumb: productThumb,
      colorHex: null,
      available: isProductPurchasable(product),
    },
    ...variants.map((variant) => ({
      variant,
      label: localized(language, variant.name_id, variant.name_en),
      thumb: getVariantPrimaryImage(variant) ?? productThumb,
      colorHex: variant.color_hex,
      available: isVariantPurchasable(product, variant),
    })),
  ];

  function handleActiveImageChange(nextId: string) {
    setActiveImageId(nextId);
    const slide = slides.find((item) => item.id === nextId);
    setSelectedId(slide?.variantId ?? null);
  }

  function handleSelectVariant(variant: ProductVariant | null) {
    setSelectedId(variant?.id ?? null);
    const mainSlide = slides.find((slide) => slide.variantId === null);
    const target = variant
      ? (slides.find((slide) => slide.variantId === variant.id) ?? mainSlide)
      : mainSlide;
    if (target) setActiveImageId(target.id);
  }

  return (
    <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
      <ProductGallery
        images={images}
        name={name}
        outOfStock={isOutOfStock}
        activeId={activeImageId}
        onActiveIdChange={handleActiveImageChange}
      />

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

        {showVariantPicker ? (
          <fieldset className="space-y-3">
            <legend className="text-sm font-medium">
              {t('products.colorLabel')}:
              <span className="ml-2 font-normal text-muted-foreground">
                {selectedLabel ?? t('products.mainVariant')}
              </span>
            </legend>
            <div className="flex flex-wrap gap-2.5">
              {pickerOptions.map((option) => {
                const isActive = (option.variant?.id ?? null) === activeOptionId;
                return (
                  <button
                    key={option.variant?.id ?? 'main'}
                    type="button"
                    onClick={() => handleSelectVariant(option.variant)}
                    aria-pressed={isActive}
                    title={
                      option.available
                        ? option.label
                        : `${option.label} · ${t('products.outOfStock')}`
                    }
                    className={cn(
                      'flex w-24 flex-col items-center gap-1.5 rounded-md border-2 p-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                      isActive
                        ? 'border-foreground font-semibold text-foreground'
                        : 'border-border text-muted-foreground hover:border-foreground/50 hover:text-foreground',
                      !option.available && 'opacity-60',
                    )}
                  >
                    <span className="relative block h-16 w-16 overflow-hidden rounded bg-muted">
                      {option.thumb ? (
                        <Image
                          src={option.thumb}
                          alt={option.label}
                          fill
                          sizes="64px"
                          loading="eager"
                          className="object-cover"
                        />
                      ) : option.colorHex ? (
                        <span
                          aria-hidden="true"
                          className="absolute inset-0"
                          style={{ backgroundColor: option.colorHex }}
                        />
                      ) : (
                        <span className="absolute inset-0 grid place-items-center text-muted-foreground">
                          <Package className="h-6 w-6" aria-hidden="true" />
                        </span>
                      )}
                      {!option.available ? (
                        <span aria-hidden="true" className="absolute inset-0 bg-background/60" />
                      ) : null}
                    </span>
                    <span className="w-full truncate text-center">{option.label}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        ) : null}

        {variantDescription ? (
          <p className="whitespace-pre-line text-xs leading-relaxed text-muted-foreground">
            {variantDescription}
          </p>
        ) : null}

        <ProductPurchase
          key={selected?.id ?? 'main'}
          productId={product.id}
          variantId={selected?.id ?? null}
          stock={stock}
          minOrder={minOrder}
        />
      </div>
    </div>
  );
}


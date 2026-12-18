'use client';

import { Images, Package } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AddToCartButton } from '@/components/catalog/add-to-cart-button';
import { Button } from '@/components/ui/button';
import { Badge, Skeleton } from '@/components/ui/feedback';
import type { AppLanguage } from '@/i18n/config';
import { localized, money } from '@/lib/localized';
import {
  getActiveVariants,
  getPrimaryImage,
  getVariantPrice,
  getVariantPrimaryImage,
  isVariantPurchasable,
} from '@/lib/product';
import { calculateDiscountPercent, cn } from '@/lib/utils';
import type { Product } from '@/types';

export function ProductCard({
  product,
  language,
  className,
}: {
  product: Product;
  language: AppLanguage;
  className?: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const imageRef = useRef<HTMLImageElement>(null);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const name = localized(language, product.name_id, product.name_en);
  const variants = getActiveVariants(product);
  const hasVariants = variants.length > 0;
  const variantImages = variants
    .map((variant) => getVariantPrimaryImage(variant))
    .filter((url): url is string => Boolean(url));
  const variantPriceList = variants.map((variant) => getVariantPrice(product, variant));
  const lowestVariantPrice = hasVariants ? Math.min(...variantPriceList) : product.price;
  const priceRange = hasVariants
    ? Math.min(...variantPriceList) !== Math.max(...variantPriceList)
    : false;
  const displayPrice = lowestVariantPrice;
  const image = getPrimaryImage(product) ?? variantImages[0] ?? null;
  const imageCount = Math.max(product.product_images?.length ?? 0, variantImages.length);
  const discount = calculateDiscountPercent(
    displayPrice,
    priceRange ? null : product.compare_at_price,
  );
  const isOutOfStock = hasVariants
    ? !variants.some((variant) => isVariantPurchasable(product, variant))
    : product.stock <= 0;
  const availableStock = hasVariants
    ? variants.reduce(
        (total, variant) =>
          isVariantPurchasable(product, variant) ? total + Math.max(0, variant.stock) : total,
        0,
      )
    : Math.max(0, product.stock);

  useEffect(() => {
    setImageLoaded(false);
    setImageFailed(false);

    // Cached images can finish loading before hydration, so onLoad may not fire.
    const node = imageRef.current;
    if (node?.complete) {
      if (node.naturalWidth > 0) setImageLoaded(true);
      else setImageFailed(true);
    }
  }, [image]);

  function handleCardClick(event: React.MouseEvent<HTMLElement>) {
    const target = event.target as HTMLElement;
    // Links and the add-to-cart button handle their own clicks.
    if (target.closest('a,button')) return;
    router.push(`/products/${product.slug}`);
  }

  return (
    <article
      onClick={handleCardClick}
      className={cn(
        'group flex h-full cursor-pointer flex-col overflow-hidden rounded-lg border border-border bg-card shadow-soft transition-shadow hover:shadow-lift',
        className,
      )}
    >
      <Link
        href={`/products/${product.slug}`}
        className="relative block aspect-square overflow-hidden bg-muted"
      >
        {image && !imageFailed ? (
          <>
            {!imageLoaded ? <Skeleton className="absolute inset-0 rounded-none" /> : null}
            <Image
              ref={imageRef}
              src={image}
              alt={name}
              fill
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
              onLoad={() => setImageLoaded(true)}
              onError={() => setImageFailed(true)}
              className={cn(
                'object-cover transition-[transform,opacity] duration-300 group-hover:scale-105',
                imageLoaded ? 'opacity-100' : 'opacity-0',
              )}
            />
          </>
        ) : (
          <span className="grid h-full place-items-center text-muted-foreground">
            <Package className="h-10 w-10" aria-hidden="true" />
          </span>
        )}
        {discount > 0 ? (
          <span className="absolute left-2 top-2">
            <Badge variant="destructive">{t('products.discountBadge', { percent: discount })}</Badge>
          </span>
        ) : null}
        {imageCount > 1 ? (
          <span
            aria-hidden="true"
            className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-foreground/70 px-2 py-1 text-[10px] font-medium text-background backdrop-blur"
          >
            <Images className="h-3 w-3" aria-hidden="true" />
            {imageCount}
          </span>
        ) : null}
      </Link>

      <div className="flex flex-1 flex-col gap-2 p-4">
        {product.brand ? (
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {product.brand}
          </p>
        ) : null}

        <h3 className="line-clamp-2 text-sm font-semibold leading-snug">
          <Link href={`/products/${product.slug}`} className="hover:text-primary">
            {name}
          </Link>
        </h3>

        <div className="mt-auto space-y-2">
          {hasVariants ? (
            <div
              className="flex flex-wrap items-center gap-1.5"
              aria-label={t('products.variantCount', { count: variants.length })}
            >
              {variants.slice(0, 6).map((variant) => (
                <span
                  key={variant.id}
                  title={localized(language, variant.name_id, variant.name_en)}
                  className="h-3.5 w-3.5 rounded-full border border-border"
                  style={variant.color_hex ? { backgroundColor: variant.color_hex } : undefined}
                />
              ))}
              {variants.length > 6 ? (
                <span className="text-[10px] font-medium text-muted-foreground">
                  +{variants.length - 6}
                </span>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-base font-semibold text-primary">
              {priceRange ? `${t('products.priceFrom')} ` : ''}
              {money(language, displayPrice)}
            </span>
            <span className="text-xs text-muted-foreground">/ {t(`units.${product.unit}`)}</span>
            {!priceRange && product.compare_at_price && product.compare_at_price > displayPrice ? (
              <span className="text-xs text-muted-foreground line-through">
                {money(language, product.compare_at_price)}
              </span>
            ) : null}
          </div>

          {isOutOfStock ? (
            <p className="text-xs font-medium text-destructive">{t('products.outOfStock')}</p>
          ) : availableStock <= 10 ? (
            <p className="text-xs font-medium text-warning-foreground dark:text-warning">
              {t('products.onlyLeft', { count: availableStock })}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">{t('products.inStock')}</p>
          )}

          {hasVariants ? (
            <Button asChild size="sm" variant="outline" className="w-full">
              <Link href={`/products/${product.slug}`}>{t('products.chooseVariant')}</Link>
            </Button>
          ) : (
            <AddToCartButton
              productId={product.id}
              stock={product.stock}
              minOrder={product.min_order}
              size="sm"
              variant="outline"
              fullWidth
            />
          )}
        </div>
      </div>
    </article>
  );
}

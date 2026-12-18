import { ProductCard } from '@/components/catalog/product-card';
import type { AppLanguage } from '@/i18n/config';
import { cn } from '@/lib/utils';
import type { Product } from '@/types';

export function ProductGrid({
  products,
  language,
  className,
  priorityCount = 4,
}: {
  products: Product[];
  language: AppLanguage;
  className?: string;
  /** How many leading cards load their photo eagerly (first visible row). */
  priorityCount?: number;
}) {
  return (
    <div
      className={cn(
        'grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4',
        className,
      )}
    >
      {products.map((product, index) => (
        <ProductCard
          key={product.id}
          product={product}
          language={language}
          priority={index < priorityCount}
        />
      ))}
    </div>
  );
}

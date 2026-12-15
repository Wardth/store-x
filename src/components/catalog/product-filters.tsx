'use client';

import { Search, SlidersHorizontal } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';
import { localized } from '@/lib/localized';
import type { Category } from '@/types';

const SORT_VALUES = ['newest', 'price_asc', 'price_desc', 'popular', 'name_asc'] as const;
const FILTER_FIELDS = ['q', 'category', 'sort', 'min', 'max'] as const;

export interface ProductFilterValues {
  q?: string;
  category?: string;
  sort?: string;
  min?: string;
  max?: string;
}

/** Plain GET form so filters work without JavaScript and stay shareable. */
export function ProductFilters({
  categories,
  values,
}: {
  categories: Category[];
  values: ProductFilterValues;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const language = i18n.language === 'en-US' ? 'en-US' : 'id-ID';

  // Client-side navigation keeps filters snappy (no full page reload); the form
  // action/method still work as a no-JavaScript fallback.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const params = new URLSearchParams();

    for (const field of FILTER_FIELDS) {
      const value = String(formData.get(field) ?? '').trim();
      if (!value) continue;
      if (field === 'sort' && value === 'newest') continue;
      params.set(field, value);
    }

    const query = params.toString();
    router.push(query ? `/products?${query}` : '/products');
  }

  return (
    <form
      action="/products"
      method="get"
      onSubmit={handleSubmit}
      className="surface-card space-y-4 p-4 sm:p-5"
      role="search"
    >
      <div className="flex items-center gap-2 text-sm font-semibold">
        <SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden="true" />
        {t('products.filters')}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="filter-q">{t('common.search')}</Label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="filter-q"
            name="q"
            defaultValue={values.q ?? ''}
            placeholder={t('products.searchPlaceholder')}
            className="pl-9"
            maxLength={80}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="filter-category">{t('products.category')}</Label>
        <Select id="filter-category" name="category" defaultValue={values.category ?? ''}>
          <option value="">{t('products.allCategories')}</option>
          {categories.map((category) => (
            <option key={category.id} value={category.slug}>
              {localized(language, category.name_id, category.name_en)}
            </option>
          ))}
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="filter-sort">{t('products.sort')}</Label>
        <Select id="filter-sort" name="sort" defaultValue={values.sort ?? 'newest'}>
          {SORT_VALUES.map((value) => (
            <option key={value} value={value}>
              {t(
                value === 'newest'
                  ? 'products.sortNewest'
                  : value === 'price_asc'
                    ? 'products.sortPriceAsc'
                    : value === 'price_desc'
                      ? 'products.sortPriceDesc'
                      : value === 'popular'
                        ? 'products.sortPopular'
                        : 'products.sortNameAsc',
              )}
            </option>
          ))}
        </Select>
      </div>

      <fieldset className="space-y-1.5">
        <legend className="mb-1.5 text-sm font-medium">{t('products.priceRange')}</legend>
        <div className="grid grid-cols-2 gap-2">
          <Input
            name="min"
            type="number"
            min={0}
            inputMode="numeric"
            defaultValue={values.min ?? ''}
            placeholder={t('products.minPrice')}
            aria-label={t('products.minPrice')}
          />
          <Input
            name="max"
            type="number"
            min={0}
            inputMode="numeric"
            defaultValue={values.max ?? ''}
            placeholder={t('products.maxPrice')}
            aria-label={t('products.maxPrice')}
          />
        </div>
      </fieldset>

      <div className="flex flex-col gap-2 pt-1">
        <Button type="submit" className="w-full">
          {t('products.applyFilters')}
        </Button>
        <Button asChild variant="ghost" className="w-full">
          <Link href="/products">{t('products.clearFilters')}</Link>
        </Button>
      </div>
    </form>
  );
}

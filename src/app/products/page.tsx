import type { Metadata } from 'next';
import Link from 'next/link';

import { ProductFilters } from '@/components/catalog/product-filters';
import { ProductGrid } from '@/components/catalog/product-grid';
import { PageHeader } from '@/components/common/page-header';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { Pagination } from '@/components/ui/pagination';
import { storeConfig } from '@/config/store-config';
import { getServerT } from '@/i18n/server';
import { getRequestLanguage } from '@/lib/language';
import { localized } from '@/lib/localized';
import { getCategories, getProducts, parseProductQuery } from '@/services/catalog.service';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Katalog Produk',
  description: 'Jelajahi material bangunan berkualitas: semen, besi, pasir, cat, dan lainnya.',
};

interface ProductsPageProps {
  searchParams: Record<string, string | string[] | undefined>;
}

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function ProductsPage({ searchParams }: ProductsPageProps) {
  const language = getRequestLanguage();
  const t = getServerT(language);

  const query = parseProductQuery(searchParams, storeConfig.pagination.catalogPageSize);
  const [categories, result] = await Promise.all([getCategories(), getProducts(query)]);

  const activeCategory = query.categorySlug
    ? categories.find((category) => category.slug === query.categorySlug)
    : undefined;
  const heading = activeCategory
    ? localized(language, activeCategory.name_id, activeCategory.name_en)
    : t('products.pageTitle');
  const description =
    (activeCategory
      ? localized(language, activeCategory.description_id, activeCategory.description_en)
      : '') || t('products.pageSubtitle');

  const from = result.total === 0 ? 0 : (result.page - 1) * result.pageSize + 1;
  const to = Math.min(result.page * result.pageSize, result.total);

  const paginationParams: Record<string, string | undefined> = {
    q: firstValue(searchParams.q),
    category: firstValue(searchParams.category),
    sort: query.sort === 'newest' ? undefined : query.sort,
    min: firstValue(searchParams.min),
    max: firstValue(searchParams.max),
  };

  return (
    <div className="container space-y-8 py-10">
      <PageHeader title={heading} description={description} eyebrow={t('products.breadcrumbProducts')} />

      <div className="grid gap-8 lg:grid-cols-[280px_1fr]">
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <ProductFilters
            key={`${firstValue(searchParams.q) ?? ''}|${firstValue(searchParams.category) ?? ''}|${query.sort}|${firstValue(searchParams.min) ?? ''}|${firstValue(searchParams.max) ?? ''}`}
            categories={categories}
            values={{
              q: firstValue(searchParams.q),
              category: firstValue(searchParams.category),
              sort: query.sort,
              min: firstValue(searchParams.min),
              max: firstValue(searchParams.max),
            }}
          />
        </aside>

        <section className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <p>
              {result.total > 0
                ? t('products.showing', { from, to, total: result.total })
                : t('common.noResults')}
            </p>
            {query.search ? (
              <p className="truncate">
                {t('common.search')}: <span className="font-medium text-foreground">{query.search}</span>
              </p>
            ) : null}
          </div>

          {!result.available ? (
            <EmptyState
              title={t('common.configurationRequired')}
              description={t('common.configurationRequiredDesc')}
              action={
                <Button asChild variant="outline">
                  <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer noopener">
                    {t('common.retry')}
                  </a>
                </Button>
              }
            />
          ) : result.products.length === 0 ? (
            <EmptyState
              title={t('products.empty')}
              description={t('products.emptyDesc')}
              action={
                <Button asChild variant="outline">
                  <Link href="/products">{t('products.clearFilters')}</Link>
                </Button>
              }
            />
          ) : (
            <ProductGrid products={result.products} language={language} />
          )}

          <Pagination
            page={result.page}
            totalPages={result.totalPages}
            basePath="/products"
            params={paginationParams}
            labels={{
              prev: t('common.prev'),
              next: t('common.next'),
              pageOf: t('products.pageOf', { page: result.page, total: result.totalPages }),
            }}
            className="pt-2"
          />
        </section>
      </div>
    </div>
  );
}

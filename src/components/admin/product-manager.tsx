'use client';

import { Plus, RotateCcw, Save, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { AdminProductCreateForm } from '@/components/admin/product-create-form';
import { AdminProductImageManager } from '@/components/admin/product-image-manager';
import { AdminVariantManager } from '@/components/admin/variant-manager';
import { Button } from '@/components/ui/button';
import { Badge, EmptyState } from '@/components/ui/feedback';
import { FieldError, Input } from '@/components/ui/input';
import type { AppLanguage } from '@/i18n/config';
import { apiFetch, resolveApiError } from '@/lib/api-client';
import { localized, money } from '@/lib/localized';
import type { Category, Product, ProductImage, ProductVariant } from '@/types';

type Translate = (key: string, options?: Record<string, unknown>) => string;

interface Draft {
  price: string;
  compareAtPrice: string;
  stock: string;
  minOrder: string;
  isActive: boolean;
  isVisible: boolean;
}

/** `products.low_stock_threshold` (0009) with a safe fallback to 10. */
function lowStockThreshold(product: Product): number {
  return product.low_stock_threshold ?? 10;
}

function isProductVisible(product: Product): boolean {
  return product.is_visible !== false;
}

function toDraft(product: Product): Draft {
  return {
    price: String(product.price),
    compareAtPrice: product.compare_at_price === null ? '' : String(product.compare_at_price),
    stock: String(product.stock),
    minOrder: String(product.min_order),
    isActive: product.is_active,
    isVisible: isProductVisible(product),
  };
}

function isDirty(product: Product, draft: Draft): boolean {
  const compareAtPrice =
    draft.compareAtPrice.trim() === '' ? null : Number(draft.compareAtPrice);
  return (
    Number(draft.price) !== product.price ||
    compareAtPrice !== product.compare_at_price ||
    Number(draft.stock) !== product.stock ||
    Number(draft.minOrder) !== product.min_order ||
    draft.isActive !== product.is_active ||
    draft.isVisible !== isProductVisible(product)
  );
}

function validateDraft(draft: Draft, t: Translate): string | null {
  const price = Number(draft.price);
  const stock = Number(draft.stock);
  const minOrder = Number(draft.minOrder);

  if (!Number.isInteger(price) || price < 0) return t('validation.priceInvalid');

  if (draft.compareAtPrice.trim() !== '') {
    const compareAtPrice = Number(draft.compareAtPrice);
    if (!Number.isInteger(compareAtPrice) || compareAtPrice < 0) {
      return t('validation.priceInvalid');
    }
    if (compareAtPrice < price) return t('admin.comparePriceInvalid');
  }

  if (!Number.isInteger(stock) || stock < 0) return t('validation.stockInvalid');
  if (!Number.isInteger(minOrder) || minOrder < 1) return t('validation.minOrderInvalid');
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
  /** False until migration 0008 is applied: colour management stays hidden. */
  variantsAvailable: boolean;
  /** False until migration 0009 is applied: the website-visibility toggle stays hidden. */
  merchandisingAvailable: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();

  const [products, setProducts] = useState(initialProducts);
  const [showCreate, setShowCreate] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(initialProducts.map((product) => [product.id, toDraft(product)])),
  );
  const [search, setSearch] = useState('');
  const [rowErrors, setRowErrors] = useState<Record<string, string | null>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const visibleProducts = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return products;
    // Search by name, brand, category and material type.
    const words = term.split(/\s+/).filter(Boolean);
    return products.filter((product) => {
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
  }, [products, search]);

  const lowStockCount = products.filter(
    (product) => product.stock <= lowStockThreshold(product),
  ).length;

  function updateDraft(productId: string, patch: Partial<Draft>) {
    setDrafts((current) => ({
      ...current,
      [productId]: { ...current[productId], ...patch },
    }));
  }

  function resetDraft(product: Product) {
    setDrafts((current) => ({ ...current, [product.id]: toDraft(product) }));
    setRowErrors((current) => ({ ...current, [product.id]: null }));
  }

  function updateProductImages(productId: string, images: ProductImage[]) {
    setProducts((current) =>
      current.map((product) =>
        product.id === productId ? { ...product, product_images: images } : product,
      ),
    );
  }

  function updateProductVariants(productId: string, variants: ProductVariant[]) {
    setProducts((current) =>
      current.map((product) =>
        product.id === productId ? { ...product, product_variants: variants } : product,
      ),
    );
  }

  function handleCreated(product: Product) {
    setProducts((current) =>
      [...current, product].sort((a, b) => a.name_id.localeCompare(b.name_id)),
    );
    setDrafts((current) => ({ ...current, [product.id]: toDraft(product) }));
    setShowCreate(false);
  }

  async function handleSave(product: Product) {
    if (savingId) return;

    const draft = drafts[product.id] ?? toDraft(product);
    const error = validateDraft(draft, t);
    if (error) {
      setRowErrors((current) => ({ ...current, [product.id]: error }));
      return;
    }

    setSavingId(product.id);
    setRowErrors((current) => ({ ...current, [product.id]: null }));

    try {
      const saved = await apiFetch<Product>('/api/admin/products', {
        method: 'PATCH',
        body: JSON.stringify({
          productId: product.id,
          price: Number(draft.price),
          compareAtPrice:
            draft.compareAtPrice.trim() === '' ? null : Number(draft.compareAtPrice),
          stock: Number(draft.stock),
          minOrder: Number(draft.minOrder),
          isActive: draft.isActive,
          isVisible: draft.isVisible,
        }),
      });

      setProducts((current) => current.map((item) => (item.id === saved.id ? saved : item)));
      setDrafts((current) => ({ ...current, [saved.id]: toDraft(saved) }));
      toast.success(t('admin.saved'));
      router.refresh();
    } catch (saveError) {
      setRowErrors((current) => ({
        ...current,
        [product.id]: resolveApiError(saveError, t),
      }));
    } finally {
      setSavingId(null);
    }
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">{t('admin.productsTitle')}</h2>
          <p className="text-sm text-muted-foreground">{t('admin.productsDesc')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">
            {t('admin.productCount', { count: products.length })}
          </Badge>
          <Badge variant={lowStockCount > 0 ? 'warning' : 'success'}>
            {t('admin.lowStockCount', { count: lowStockCount })}
          </Badge>
          <Button
            type="button"
            size="sm"
            onClick={() => setShowCreate((open) => !open)}
            disabled={categories.length === 0}
            title={categories.length === 0 ? t('admin.productCategoryEmpty') : undefined}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('admin.addProduct')}
          </Button>
        </div>
      </div>

      {showCreate ? (
        <AdminProductCreateForm
          categories={categories}
          language={language}
          onCreated={handleCreated}
          onCancel={() => setShowCreate(false)}
        />
      ) : null}

      <div className="relative max-w-sm">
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

      {visibleProducts.length === 0 ? (
        <EmptyState title={t('admin.noProducts')} description={t('admin.noProductsDesc')} />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full min-w-[960px] border-collapse text-sm">
            <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">{t('admin.productName')}</th>
                <th className="px-3 py-3 font-semibold">{t('admin.price')}</th>
                <th className="px-3 py-3 font-semibold">{t('admin.compareAtPrice')}</th>
                <th className="px-3 py-3 font-semibold">{t('admin.stock')}</th>
                <th className="px-3 py-3 font-semibold">{t('admin.minOrder')}</th>
                <th className="px-3 py-3 font-semibold">{t('admin.status')}</th>
                <th className="px-4 py-3 text-right font-semibold">{t('admin.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {visibleProducts.map((product) => {
                const draft = drafts[product.id] ?? toDraft(product);
                const dirty = isDirty(product, draft);
                const rowError = rowErrors[product.id];

                return (
                  <tr key={product.id} className="border-t border-border align-top">
                    <td className="px-4 py-3">
                      <p className="font-medium">
                        {localized(language, product.name_id, product.name_en)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {product.sku}
                        {product.brand ? ` · ${product.brand}` : ''}
                        {product.category
                          ? ` · ${localized(language, product.category.name_id, product.category.name_en)}`
                          : ''}
                      </p>
                      {product.material_type ? (
                        <p className="text-xs text-muted-foreground">{product.material_type}</p>
                      ) : null}
                      <p className="text-xs text-muted-foreground">
                        {money(language, Number(draft.price) || 0)} /{' '}
                        {t(`units.${product.price_unit ?? product.unit}`)}
                      </p>
                      {(product.product_variants?.length ?? 0) > 0 ? (
                        <p className="text-xs text-muted-foreground">
                          {t('admin.variantCount', {
                            count: product.product_variants?.length ?? 0,
                          })}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-3 py-3">
                      <Input
                        type="number"
                        min={0}
                        step={1000}
                        inputMode="numeric"
                        value={draft.price}
                        onChange={(event) =>
                          updateDraft(product.id, { price: event.target.value })
                        }
                        aria-label={`${t('admin.price')} ${product.sku}`}
                        aria-invalid={Boolean(rowError)}
                        className="w-32"
                      />
                    </td>
                    <td className="px-3 py-3">
                      <Input
                        type="number"
                        min={0}
                        step={1000}
                        inputMode="numeric"
                        placeholder="-"
                        value={draft.compareAtPrice}
                        onChange={(event) =>
                          updateDraft(product.id, { compareAtPrice: event.target.value })
                        }
                        aria-label={`${t('admin.compareAtPrice')} ${product.sku}`}
                        className="w-32"
                      />
                    </td>
                    <td className="px-3 py-3">
                      <Input
                        type="number"
                        min={0}
                        step={1}
                        inputMode="numeric"
                        value={draft.stock}
                        onChange={(event) =>
                          updateDraft(product.id, { stock: event.target.value })
                        }
                        aria-label={`${t('admin.stock')} ${product.sku}`}
                        aria-invalid={Boolean(rowError)}
                        className="w-24"
                      />
                      {product.stock <= lowStockThreshold(product) ? (
                        <p className="mt-1 text-xs font-medium text-warning-foreground dark:text-warning">
                          {t('admin.lowStock')}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-3 py-3">
                      <Input
                        type="number"
                        min={1}
                        step={1}
                        inputMode="numeric"
                        value={draft.minOrder}
                        onChange={(event) =>
                          updateDraft(product.id, { minOrder: event.target.value })
                        }
                        aria-label={`${t('admin.minOrder')} ${product.sku}`}
                        aria-invalid={Boolean(rowError)}
                        className="w-20"
                      />
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-col items-start gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateDraft(product.id, { isActive: !draft.isActive })}
                          title={draft.isActive ? t('admin.deactivate') : t('admin.activate')}
                        >
                          <Badge variant={draft.isActive ? 'success' : 'secondary'}>
                            {draft.isActive ? t('admin.active') : t('admin.inactive')}
                          </Badge>
                        </button>
                        {merchandisingAvailable ? (
                          <button
                            type="button"
                            onClick={() => updateDraft(product.id, { isVisible: !draft.isVisible })}
                            title={
                              draft.isVisible
                                ? t('admin.hideFromWebsite')
                                : t('admin.showOnWebsite')
                            }
                            aria-pressed={draft.isVisible}
                          >
                            <Badge variant={draft.isVisible ? 'outline' : 'warning'}>
                              {draft.isVisible
                                ? t('admin.visibleLabel')
                                : t('admin.hiddenLabel')}
                            </Badge>
                          </button>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        {variantsAvailable ? (
                          <AdminVariantManager
                            product={product}
                            language={language}
                            onVariantsChange={updateProductVariants}
                          />
                        ) : null}
                        <AdminProductImageManager
                          product={product}
                          onImagesChange={updateProductImages}
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => resetDraft(product)}
                          disabled={!dirty || savingId === product.id}
                          aria-label={t('admin.resetRow')}
                        >
                          <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void handleSave(product)}
                          disabled={!dirty || savingId === product.id}
                          isLoading={savingId === product.id}
                        >
                          <Save className="h-4 w-4" aria-hidden="true" />
                          {t('common.save')}
                        </Button>
                      </div>
                      <FieldError message={rowError} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}


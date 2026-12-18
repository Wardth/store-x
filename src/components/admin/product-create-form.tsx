'use client';

import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, Plus, Save, Trash2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { CategoryPicker } from '@/components/admin/category-picker';
import { AdminImagePicker, type PendingImage } from '@/components/admin/image-picker';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/feedback';
import { FieldError, Input, Label, Select, Textarea } from '@/components/ui/input';
import type { AppLanguage } from '@/i18n/config';
import { apiFetchForm, resolveApiError } from '@/lib/api-client';
import { PRODUCT_UNITS } from '@/lib/product-units';
import { skuPreview } from '@/lib/sku';
import {
  emptyVariantDraft,
  validateVariantDraft,
  variantPayloadFromDraft,
  type VariantFormDraft,
} from '@/lib/variant-form';
import type { Category, Product, ProductUnit } from '@/types';

type Translate = (key: string, options?: Record<string, unknown>) => string;

interface ProductDraft {
  categoryId: string;
  sku: string;
  nameId: string;
  descriptionId: string;
  brand: string;
  materialType: string;
  unit: ProductUnit;
  price: string;
  compareAtPrice: string;
  stock: string;
  minOrder: string;
}

interface VariantEntry {
  key: string;
  draft: VariantFormDraft;
  images: PendingImage[];
  collapsed: boolean;
}

function emptyDraft(categoryId: string): ProductDraft {
  return {
    categoryId,
    sku: '',
    nameId: '',
    descriptionId: '',
    brand: '',
    materialType: '',
    unit: 'unit',
    price: '',
    compareAtPrice: '',
    stock: '0',
    minOrder: '1',
  };
}

function entryKey(): string {
  return `variant-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Main-product validation. With variants the main price/stock boxes are hidden
 * and ignored (their values come from the variants), so they are only required
 * when the product has no variants.
 */
function validateMain(
  draft: ProductDraft,
  skuEdited: boolean,
  hasVariants: boolean,
  t: Translate,
): string | null {
  if (draft.categoryId === '') return t('validation.required');
  if (skuEdited && draft.sku.trim() !== '') {
    if (!/^[A-Z0-9._-]{2,40}$/.test(draft.sku.trim().toUpperCase())) {
      return t('validation.skuInvalid');
    }
  }
  if (draft.nameId.trim().length < 3) return t('validation.nameMin');
  if (draft.descriptionId.length > 2000) return t('validation.descriptionMax2000');
  if (draft.brand.trim().length > 60) return t('validation.brandMax');
  if (draft.materialType.trim().length > 60) return t('validation.materialMax');

  if (!hasVariants) {
    const price = Number(draft.price);
    if (draft.price.trim() === '' || !Number.isInteger(price) || price < 0) {
      return t('validation.priceInvalid');
    }
    if (draft.compareAtPrice.trim() !== '') {
      const compareAtPrice = Number(draft.compareAtPrice);
      if (!Number.isInteger(compareAtPrice) || compareAtPrice < 0) {
        return t('validation.priceInvalid');
      }
      if (compareAtPrice < price) return t('admin.comparePriceInvalid');
    }
    const stock = Number(draft.stock);
    if (draft.stock.trim() === '' || !Number.isInteger(stock) || stock < 0) {
      return t('validation.stockInvalid');
    }
    const minOrder = Number(draft.minOrder);
    if (draft.minOrder.trim() === '' || !Number.isInteger(minOrder) || minOrder < 1) {
      return t('validation.minOrderInvalid');
    }
  }
  return null;
}

export function AdminProductCreateForm({
  categories,
  language,
  onCreated,
  onCancel,
  onCategoryCreated,
}: {
  categories: Category[];
  language: AppLanguage;
  onCreated: (product: Product) => void;
  onCancel: () => void;
  /** Lets the product list reuse a category created from this form. */
  onCategoryCreated?: (category: Category) => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();

  const [categoryOptions, setCategoryOptions] = useState<Category[]>(categories);
  const [draft, setDraft] = useState<ProductDraft>(() => emptyDraft(categories[0]?.id ?? ''));
  const [skuEdited, setSkuEdited] = useState(false);
  const [images, setImages] = useState<PendingImage[]>([]);
  const [variants, setVariants] = useState<VariantEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const skuPreviewValue = skuPreview(`${draft.brand} ${draft.nameId}`);
  const hasVariants = variants.length > 0;

  function patch(next: Partial<ProductDraft>) {
    setDraft((current) => ({ ...current, ...next }));
  }

  function handleCategoryCreated(category: Category) {
    setCategoryOptions((current) =>
      current.some((item) => item.id === category.id) ? current : [...current, category],
    );
    onCategoryCreated?.(category);
    patch({ categoryId: category.id });
  }

  function addVariant() {
    setVariants((current) => [
      ...current,
      { key: entryKey(), draft: emptyVariantDraft(), images: [], collapsed: false },
    ]);
  }

  function removeVariant(key: string) {
    setVariants((current) => {
      const target = current.find((entry) => entry.key === key);
      target?.images.forEach((image) => URL.revokeObjectURL(image.previewUrl));
      return current.filter((entry) => entry.key !== key);
    });
  }

  function moveVariant(index: number, delta: number) {
    setVariants((current) => {
      const target = index + delta;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  }

  function toggleVariant(key: string) {
    setVariants((current) =>
      current.map((entry) =>
        entry.key === key ? { ...entry, collapsed: !entry.collapsed } : entry,
      ),
    );
  }

  function updateVariantField(key: string, nextPatch: Partial<VariantFormDraft>) {
    setVariants((current) =>
      current.map((entry) =>
        entry.key === key ? { ...entry, draft: { ...entry.draft, ...nextPatch } } : entry,
      ),
    );
  }

  function updateVariantImages(key: string, nextImages: PendingImage[]) {
    setVariants((current) =>
      current.map((entry) => (entry.key === key ? { ...entry, images: nextImages } : entry)),
    );
  }

  /** Parent values derived from the variants (price/stock pools stay in sync). */
  function derivedPricing(): {
    price: number;
    compareAtPrice: number | null;
    stock: number;
    minOrder: number;
  } {
    const prices = variants.map((entry) => Number(entry.draft.price));
    const price = Math.min(...prices);
    const cheapest = variants.reduce(
      (min, entry) => (Number(entry.draft.price) < Number(min.draft.price) ? entry : min),
      variants[0],
    );
    const cheapestCompare = cheapest.draft.comparePrice.trim();
    const compareAtPrice =
      cheapestCompare !== '' && Number(cheapestCompare) > price ? Number(cheapestCompare) : null;
    const stock = variants.reduce((total, entry) => total + Number(entry.draft.stock), 0);
    const minOrder = Math.min(...variants.map((entry) => Number(entry.draft.minOrder)));
    return { price, compareAtPrice, stock, minOrder };
  }

  async function handleSubmit() {
    if (isSaving) return;

    const mainError = validateMain(draft, skuEdited, hasVariants, t);
    if (mainError) {
      setError(mainError);
      return;
    }

    for (let index = 0; index < variants.length; index += 1) {
      const variantError = validateVariantDraft(variants[index].draft, t);
      if (variantError) {
        setError(`${t('admin.newVariant')} ${index + 1}: ${variantError}`);
        return;
      }
    }

    if (hasVariants) {
      const names = variants.map((entry) => entry.draft.nameId.trim().toLowerCase());
      if (new Set(names).size !== names.length) {
        setError(t('admin.variantNameExists'));
        return;
      }
    }

    setIsSaving(true);
    setError(null);

    try {
      const typedSku = draft.sku.trim().toUpperCase();
      // With variants the parent price/stock are derived; without variants the
      // main product boxes are used exactly as before.
      const pricing = hasVariants
        ? derivedPricing()
        : {
            price: Number(draft.price),
            compareAtPrice:
              draft.compareAtPrice.trim() === '' ? null : Number(draft.compareAtPrice),
            stock: Number(draft.stock),
            minOrder: Number(draft.minOrder),
          };

      // Product, main photos, variants and variant photos travel in ONE request
      // so the server can store the whole bundle atomically.
      const payload = {
        product: {
          categoryId: draft.categoryId,
          ...(skuEdited && typedSku !== '' ? { sku: typedSku } : {}),
          nameId: draft.nameId.trim(),
          descriptionId: draft.descriptionId.trim() === '' ? null : draft.descriptionId.trim(),
          price: pricing.price,
          compareAtPrice: pricing.compareAtPrice,
          unit: draft.unit,
          stock: pricing.stock,
          minOrder: pricing.minOrder,
          materialType: draft.materialType.trim() === '' ? null : draft.materialType.trim(),
          brand: draft.brand.trim() === '' ? null : draft.brand.trim(),
        },
        variants: variants.map((entry) => variantPayloadFromDraft(entry.draft)),
      };

      const form = new FormData();
      form.append('payload', JSON.stringify(payload));
      images.forEach((image) => form.append('images', image.file));
      variants.forEach((entry, index) => {
        entry.images.forEach((image) => form.append(`variantImages:${index}`, image.file));
      });

      const created = await apiFetchForm<Product>('/api/admin/products', form);

      onCreated(created);
      toast.success(t('admin.productCreated'));
      router.push(`/admin/products/${created.id}`);
    } catch (submitError) {
      const message = resolveApiError(submitError, t);
      setError(message);
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="surface-card space-y-4 border-primary/40 p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">{t('admin.newProductTitle')}</h3>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={isSaving}>
          <X className="h-4 w-4" aria-hidden="true" />
          {t('admin.cancelEdit')}
        </Button>
      </div>

      <p className="text-xs text-muted-foreground">{t('admin.newProductDesc')}</p>

      <div className="grid gap-4 md:grid-cols-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground md:col-span-2">
          {t('admin.formSectionInfo')}
        </h4>
        <div className="md:col-span-2">
          <Label htmlFor="new-product-name" required>
            {t('admin.productName')}
          </Label>
          <Input
            id="new-product-name"
            value={draft.nameId}
            onChange={(event) => patch({ nameId: event.target.value })}
            placeholder={t('admin.productNamePlaceholder')}
            maxLength={120}
          />
        </div>
        <div>
          <Label htmlFor="new-product-brand">{t('admin.productBrand')}</Label>
          <Input
            id="new-product-brand"
            value={draft.brand}
            onChange={(event) => patch({ brand: event.target.value })}
            placeholder={t('admin.productBrandPlaceholder')}
            maxLength={60}
          />
        </div>
        <div>
          <Label htmlFor="new-product-category" required>
            {t('admin.productCategory')}
          </Label>
          <CategoryPicker
            id="new-product-category"
            categories={categoryOptions}
            value={draft.categoryId}
            onChange={(categoryId) => patch({ categoryId })}
            onCategoryCreated={handleCategoryCreated}
            language={language}
            disabled={isSaving}
          />
        </div>
        <div>
          <Label htmlFor="new-product-material">{t('admin.productMaterialType')}</Label>
          <Input
            id="new-product-material"
            value={draft.materialType}
            onChange={(event) => patch({ materialType: event.target.value })}
            placeholder={t('admin.productMaterialTypePlaceholder')}
            maxLength={60}
          />
        </div>
        <div>
          <Label htmlFor="new-product-sku">{t('admin.productSku')}</Label>
          <Input
            id="new-product-sku"
            value={skuEdited ? draft.sku : skuPreviewValue}
            onFocus={() => {
              if (!skuEdited) {
                setSkuEdited(true);
                patch({ sku: '' });
              }
            }}
            onChange={(event) => patch({ sku: event.target.value.toUpperCase() })}
            placeholder={t('admin.skuAutoPlaceholder', { sku: skuPreviewValue })}
            className="uppercase"
          />
          <p className="mt-1 text-xs text-muted-foreground">{t('admin.skuAutoHint')}</p>
        </div>
        <div>
          <Label htmlFor="new-product-unit" required>
            {t('admin.productUnit')}
          </Label>
          <Select
            id="new-product-unit"
            value={draft.unit}
            onChange={(event) => patch({ unit: event.target.value as ProductUnit })}
          >
            {PRODUCT_UNITS.map((unit) => (
              <option key={unit} value={unit}>
                {t(`units.${unit}`)}
              </option>
            ))}
          </Select>
        </div>
        <div className="md:col-span-2">
          <Label htmlFor="new-product-desc">{t('admin.productDescriptionId')}</Label>
          <Textarea
            id="new-product-desc"
            rows={3}
            value={draft.descriptionId}
            onChange={(event) => patch({ descriptionId: event.target.value })}
            maxLength={2000}
          />
        </div>
        <div className="md:col-span-2">
          <AdminImagePicker
            label={t('admin.productImages')}
            hint={t('admin.productImagesHint')}
            images={images}
            onChange={setImages}
          />
        </div>
      </div>

      {/* Variants are always available: the section must be visible the moment the
          form opens, never gated behind saving the product first. */}
      <section className="space-y-3 rounded-lg border border-border p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-0.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t('admin.productVariantsTitle')}
              </h4>
              <p className="text-xs text-muted-foreground">{t('admin.productVariantsDesc')}</p>
            </div>
            <Badge variant="outline">{t('admin.variantCount', { count: variants.length })}</Badge>
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={addVariant}
            disabled={isSaving}
            className="w-full border-dashed sm:w-auto"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('admin.addVariant')}
          </Button>

          {variants.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {t('admin.noVariantsTitle')} — {t('admin.noVariantsDesc')}
            </p>
          ) : (
            <ul className="space-y-4">
              {variants.map((entry, index) => (
                <li
                  key={entry.key}
                  className="space-y-4 rounded-lg border border-border bg-secondary/20 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h5 className="flex min-w-0 items-center gap-2 text-sm font-semibold">
                      <span>
                        {t('admin.newVariant')} {index + 1}
                      </span>
                      {entry.draft.nameId.trim() !== '' ? (
                        <span className="truncate font-normal text-muted-foreground">
                          {entry.draft.nameId.trim()}
                        </span>
                      ) : null}
                    </h5>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="px-2"
                        onClick={() => toggleVariant(entry.key)}
                        disabled={isSaving}
                        aria-label={
                          entry.collapsed ? t('admin.expandVariant') : t('admin.collapseVariant')
                        }
                        title={
                          entry.collapsed ? t('admin.expandVariant') : t('admin.collapseVariant')
                        }
                        aria-expanded={!entry.collapsed}
                      >
                        {entry.collapsed ? (
                          <ChevronDown className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <ChevronUp className="h-4 w-4" aria-hidden="true" />
                        )}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="px-2"
                        onClick={() => moveVariant(index, -1)}
                        disabled={index === 0 || isSaving}
                        aria-label={t('admin.moveVariantUp')}
                        title={t('admin.moveVariantUp')}
                      >
                        <ArrowUp className="h-4 w-4" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="px-2"
                        onClick={() => moveVariant(index, 1)}
                        disabled={index === variants.length - 1 || isSaving}
                        aria-label={t('admin.moveVariantDown')}
                        title={t('admin.moveVariantDown')}
                      >
                        <ArrowDown className="h-4 w-4" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="px-2 text-destructive hover:text-destructive"
                        onClick={() => removeVariant(entry.key)}
                        disabled={isSaving}
                        aria-label={t('admin.variantDelete')}
                        title={t('admin.variantDelete')}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>

                  {entry.collapsed ? null : (
                    <>
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <div className="sm:col-span-2 lg:col-span-2">
                          <Label htmlFor={`variant-name-${entry.key}`} required>
                            {t('admin.variantNameId')}
                          </Label>
                          <Input
                            id={`variant-name-${entry.key}`}
                            value={entry.draft.nameId}
                            onChange={(event) =>
                              updateVariantField(entry.key, { nameId: event.target.value })
                            }
                            placeholder={t('admin.variantNamePlaceholder')}
                            maxLength={40}
                          />
                        </div>
                        <div>
                          <Label htmlFor={`variant-sku-${entry.key}`}>
                            {t('admin.variantSku')}
                          </Label>
                          <Input
                            id={`variant-sku-${entry.key}`}
                            value={entry.draft.sku}
                            onChange={(event) =>
                              updateVariantField(entry.key, {
                                sku: event.target.value.toUpperCase(),
                              })
                            }
                            placeholder={t('admin.variantSkuPlaceholder')}
                            className="uppercase"
                          />
                        </div>
                        <div className="sm:col-span-2 lg:col-span-3">
                          <AdminImagePicker
                            label={t('admin.variantImages')}
                            images={entry.images}
                            onChange={(nextImages) => updateVariantImages(entry.key, nextImages)}
                          />
                        </div>
                        <div>
                          <Label htmlFor={`variant-price-${entry.key}`} required>
                            {t('admin.variantPrice')}
                          </Label>
                          <Input
                            id={`variant-price-${entry.key}`}
                            type="number"
                            min={0}
                            step={1000}
                            inputMode="numeric"
                            value={entry.draft.price}
                            onChange={(event) =>
                              updateVariantField(entry.key, { price: event.target.value })
                            }
                            placeholder={t('admin.variantPricePlaceholder')}
                          />
                        </div>
                        <div>
                          <Label htmlFor={`variant-compare-${entry.key}`}>
                            {t('admin.variantComparePrice')}
                          </Label>
                          <Input
                            id={`variant-compare-${entry.key}`}
                            type="number"
                            min={0}
                            step={1000}
                            inputMode="numeric"
                            placeholder="-"
                            value={entry.draft.comparePrice}
                            onChange={(event) =>
                              updateVariantField(entry.key, { comparePrice: event.target.value })
                            }
                          />
                        </div>
                        <div>
                          <Label htmlFor={`variant-stock-${entry.key}`} required>
                            {t('admin.variantStock')}
                          </Label>
                          <Input
                            id={`variant-stock-${entry.key}`}
                            type="number"
                            min={0}
                            step={1}
                            inputMode="numeric"
                            value={entry.draft.stock}
                            onChange={(event) =>
                              updateVariantField(entry.key, { stock: event.target.value })
                            }
                          />
                        </div>
                        <div>
                          <Label htmlFor={`variant-min-order-${entry.key}`} required>
                            {t('admin.variantMinOrder')}
                          </Label>
                          <Input
                            id={`variant-min-order-${entry.key}`}
                            type="number"
                            min={1}
                            step={1}
                            inputMode="numeric"
                            value={entry.draft.minOrder}
                            onChange={(event) =>
                              updateVariantField(entry.key, { minOrder: event.target.value })
                            }
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <Label htmlFor={`variant-desc-${entry.key}`}>
                            {t('admin.variantDescription')}
                          </Label>
                          <Textarea
                            id={`variant-desc-${entry.key}`}
                            rows={2}
                            value={entry.draft.description}
                            onChange={(event) =>
                              updateVariantField(entry.key, { description: event.target.value })
                            }
                            placeholder={t('admin.variantDescriptionPlaceholder')}
                            maxLength={2000}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={entry.draft.isActive}
                            onChange={(event) =>
                              updateVariantField(entry.key, { isActive: event.target.checked })
                            }
                            className="h-4 w-4 accent-primary"
                          />
                          {t('admin.variantActiveLabel')}
                        </label>
                        <span className="text-xs text-muted-foreground">
                          {t('admin.variantActiveHint')}
                        </span>
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

      {hasVariants ? (
        <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
          {t('admin.productPriceDerivedHint')}
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-0.5 md:col-span-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t('admin.productPriceSection')}
            </h4>
            <p className="text-xs text-muted-foreground">{t('admin.productPriceSectionHint')}</p>
          </div>
          <div>
            <Label htmlFor="new-product-price" required>
              {t('admin.price')}
            </Label>
            <Input
              id="new-product-price"
              type="number"
              min={0}
              step={1000}
              inputMode="numeric"
              value={draft.price}
              onChange={(event) => patch({ price: event.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="new-product-compare">{t('admin.compareAtPrice')}</Label>
            <Input
              id="new-product-compare"
              type="number"
              min={0}
              step={1000}
              inputMode="numeric"
              placeholder="-"
              value={draft.compareAtPrice}
              onChange={(event) => patch({ compareAtPrice: event.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="new-product-stock" required>
              {t('admin.stock')}
            </Label>
            <Input
              id="new-product-stock"
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              value={draft.stock}
              onChange={(event) => patch({ stock: event.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="new-product-min-order" required>
              {t('admin.minOrder')}
            </Label>
            <Input
              id="new-product-min-order"
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              value={draft.minOrder}
              onChange={(event) => patch({ minOrder: event.target.value })}
            />
          </div>
        </div>
      )}

      <FieldError message={error} />

      <Button
        type="button"
        onClick={() => void handleSubmit()}
        isLoading={isSaving}
        disabled={isSaving}
      >
        <Save className="h-4 w-4" aria-hidden="true" />
        {t('admin.createProduct')}
      </Button>
    </div>
  );
}


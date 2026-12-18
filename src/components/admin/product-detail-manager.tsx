'use client';

import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Package,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { AdminImagePicker, type PendingImage } from '@/components/admin/image-picker';
import { CategoryPicker } from '@/components/admin/category-picker';
import { AdminProductImageManager } from '@/components/admin/product-image-manager';
import { AdminVariantImageGrid } from '@/components/admin/variant-image-grid';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/feedback';
import { FieldError, Input, Label, Select, Textarea } from '@/components/ui/input';
import type { AppLanguage } from '@/i18n/config';
import { apiFetch, apiFetchForm, resolveApiError } from '@/lib/api-client';
import { localized } from '@/lib/localized';
import { PRODUCT_IMAGE_MAX_COUNT } from '@/lib/product-images';
import { PRODUCT_UNITS } from '@/lib/product-units';
import { cn } from '@/lib/utils';
import {
  emptyVariantDraft,
  validateVariantDraft,
  variantDraftFrom,
  variantPayloadFromDraft,
  type VariantFormDraft,
} from '@/lib/variant-form';
import type { Category, Product, ProductImage, ProductUnit, ProductVariant } from '@/types';

function sortVariants(list: ProductVariant[]): ProductVariant[] {
  return [...list].sort(
    (a, b) => a.sort_order - b.sort_order || a.name_id.localeCompare(b.name_id),
  );
}

function tabClass(active: boolean): string {
  return cn(
    'inline-flex max-w-full items-center gap-2 rounded-lg border-2 px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
    active
      ? 'border-foreground bg-secondary font-semibold text-foreground'
      : 'border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground',
  );
}

/** Unsaved new variant kept in the parent so switching tabs never loses input. */
interface VariantDraftEntry {
  key: string;
  draft: VariantFormDraft;
  images: PendingImage[];
}

const DRAFT_PREFIX = 'draft:';

function newDraftKey(): string {
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function hasDraftData(entry: VariantDraftEntry): boolean {
  const { draft } = entry;
  return (
    entry.images.length > 0 ||
    draft.nameId.trim() !== '' ||
    draft.sku.trim() !== '' ||
    draft.description.trim() !== '' ||
    draft.price.trim() !== '' ||
    draft.comparePrice.trim() !== '' ||
    draft.stock !== '0' ||
    draft.minOrder !== '1'
  );
}

/** Small red X at the top-right corner of a variant tab (removes it). */
function TabRemoveButton({
  label,
  onClick,
  disabled = false,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="absolute -right-2 -top-2 z-10 grid h-6 w-6 place-items-center rounded-full border border-border bg-background text-muted-foreground shadow-soft transition-colors hover:border-destructive hover:bg-destructive hover:text-destructive-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
    >
      <X className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );
}

export function AdminProductDetailManager({
  product,
  categories,
  language,
  variantsAvailable,
  merchandisingAvailable,
  variantDetailsAvailable,
}: {
  product: Product;
  categories: Category[];
  language: AppLanguage;
  variantsAvailable: boolean;
  merchandisingAvailable: boolean;
  variantDetailsAvailable: boolean;
}) {
  const { t } = useTranslation();

  const [current, setCurrent] = useState(product);
  const [variants, setVariants] = useState<ProductVariant[]>(() =>
    sortVariants(product.product_variants ?? []),
  );
  // New variants start as drafts owned by this component, so their fields and
  // photos survive when the owner jumps back to the "Produk Utama" tab.
  const [drafts, setDrafts] = useState<VariantDraftEntry[]>([]);
  const [selected, setSelected] = useState<string>('main');
  const [busyVariantId, setBusyVariantId] = useState<string | null>(null);

  useEffect(() => {
    setCurrent(product);
    setVariants(sortVariants(product.product_variants ?? []));
  }, [product]);

  const selectedDraftKey = selected.startsWith(DRAFT_PREFIX)
    ? selected.slice(DRAFT_PREFIX.length)
    : null;
  const selectedVariant =
    selected === 'main' || selectedDraftKey
      ? null
      : (variants.find((variant) => variant.id === selected) ?? null);

  useEffect(() => {
    if (selected === 'main') return;
    if (selectedDraftKey) {
      if (!drafts.some((entry) => entry.key === selectedDraftKey)) setSelected('main');
      return;
    }
    if (!variants.some((variant) => variant.id === selected)) setSelected('main');
  }, [drafts, selected, selectedDraftKey, variants]);

  const categoryName = current.category
    ? localized(language, current.category.name_id, current.category.name_en)
    : null;

  function commitVariants(next: ProductVariant[]) {
    const sorted = sortVariants(next);
    setVariants(sorted);
    setCurrent((previous) => ({ ...previous, product_variants: sorted }));
  }

  function handleMainSaved(saved: Product) {
    setCurrent(saved);
    setVariants(sortVariants(saved.product_variants ?? []));
  }

  function handleProductImagesChange(images: ProductImage[]) {
    setCurrent((previous) => ({ ...previous, product_images: images }));
  }

  function handleVariantSaved(saved: ProductVariant) {
    commitVariants(variants.map((variant) => (variant.id === saved.id ? saved : variant)));
  }

  function handleVariantDeleted(variantId: string) {
    commitVariants(variants.filter((variant) => variant.id !== variantId));
    setSelected((previous) => (previous === variantId ? 'main' : previous));
  }

  /** X on a saved variant tab: asks for confirmation, then deletes it. */
  async function removeVariant(variantId: string) {
    if (busyVariantId) return;
    if (!window.confirm(t('admin.variantDeleteConfirm'))) return;

    setBusyVariantId(variantId);
    try {
      await apiFetch<{ variantId: string }>('/api/admin/products/variants', {
        method: 'DELETE',
        body: JSON.stringify({ variantId }),
      });
      toast.success(t('admin.variantDeleted'));
      handleVariantDeleted(variantId);
    } catch (error) {
      toast.error(resolveApiError(error, t));
    } finally {
      setBusyVariantId(null);
    }
  }

  function addDraftVariant() {
    const key = newDraftKey();
    setDrafts((previous) => [
      ...previous,
      { key, draft: emptyVariantDraft(), images: [] },
    ]);
    setSelected(`${DRAFT_PREFIX}${key}`);
  }

  /** X on a draft tab: discards the unsaved variant (asks first if it has data). */
  function removeDraftVariant(key: string) {
    const entry = drafts.find((item) => item.key === key);
    if (!entry) return;
    if (hasDraftData(entry) && !window.confirm(t('admin.discardDraftConfirm'))) return;

    entry.images.forEach((image) => URL.revokeObjectURL(image.previewUrl));
    setDrafts((previous) => previous.filter((item) => item.key !== key));
    setSelected((previous) => (previous === `${DRAFT_PREFIX}${key}` ? 'main' : previous));
  }

  function updateDraft(key: string, patch: Partial<VariantFormDraft>) {
    setDrafts((previous) =>
      previous.map((entry) =>
        entry.key === key ? { ...entry, draft: { ...entry.draft, ...patch } } : entry,
      ),
    );
  }

  function updateDraftImages(key: string, images: PendingImage[]) {
    setDrafts((previous) =>
      previous.map((entry) => (entry.key === key ? { ...entry, images } : entry)),
    );
  }

  function handleDraftCreated(key: string, saved: ProductVariant) {
    const entry = drafts.find((item) => item.key === key);
    entry?.images.forEach((image) => URL.revokeObjectURL(image.previewUrl));
    setDrafts((previous) => previous.filter((item) => item.key !== key));
    commitVariants([...variants, saved]);
    setSelected(saved.id);
  }

  function stepVariant(delta: number) {
    if (variants.length === 0) return;
    const currentIndex = selectedVariant
      ? variants.findIndex((variant) => variant.id === selectedVariant.id)
      : -1;
    const nextIndex =
      currentIndex === -1
        ? delta > 0
          ? 0
          : variants.length - 1
        : (currentIndex + delta + variants.length) % variants.length;
    setSelected(variants[nextIndex].id);
  }

  async function moveVariant(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= variants.length) return;

    const ordered = [...variants];
    const [item] = ordered.splice(index, 1);
    ordered.splice(target, 0, item);

    const previousOrder = new Map(variants.map((variant) => [variant.id, variant.sort_order]));
    const updated = ordered.map((variant, order) => ({ ...variant, sort_order: order }));

    try {
      for (const variant of updated) {
        if (previousOrder.get(variant.id) !== variant.sort_order) {
          await apiFetch<ProductVariant>('/api/admin/products/variants', {
            method: 'PATCH',
            body: JSON.stringify({ variantId: variant.id, sortOrder: variant.sort_order }),
          });
        }
      }
      commitVariants(updated);
      toast.success(t('admin.saved'));
    } catch (error) {
      toast.error(resolveApiError(error, t));
    }
  }

  return (
    <section className="space-y-5">
      <div className="space-y-3">
        <Link
          href="/admin/products"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t('admin.backToProducts')}
        </Link>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold tracking-tight">{current.name_id}</h2>
            <p className="text-sm text-muted-foreground">
              {current.sku}
              {current.brand ? ` · ${current.brand}` : ''}
              {categoryName ? ` · ${categoryName}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={current.is_active ? 'success' : 'secondary'}>
              {current.is_active ? t('admin.active') : t('admin.inactive')}
            </Badge>
            {merchandisingAvailable ? (
              <Badge variant={current.is_visible === false ? 'warning' : 'outline'}>
                {current.is_visible === false ? t('admin.hiddenLabel') : t('admin.visibleLabel')}
              </Badge>
            ) : null}
          </div>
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

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div
          role="tablist"
          aria-label={t('admin.productVariantsTitle')}
          className="flex flex-1 flex-wrap items-center gap-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selected === 'main'}
            onClick={() => setSelected('main')}
            className={tabClass(selected === 'main')}
          >
            <span className="grid h-9 w-9 place-items-center rounded bg-muted">
              <Package className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="truncate">{t('admin.mainProductTab')}</span>
          </button>

          {variants.map((variant) => {
            const active = selected === variant.id;
            const label = localized(language, variant.name_id, variant.name_en);
            const sortedImages = [...(variant.variant_images ?? [])].sort(
              (a, b) =>
                Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order,
            );
            const thumb = sortedImages[0]?.url ?? null;

            return (
              <div key={variant.id} className="relative">
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelected(variant.id)}
                  title={variant.is_active ? label : `${label} · ${t('admin.inactive')}`}
                  className={cn(tabClass(active), 'pr-8')}
                >
                  <span className="relative block h-9 w-9 shrink-0 overflow-hidden rounded bg-muted">
                    {thumb ? (
                      <Image
                        src={thumb}
                        alt=""
                        fill
                        sizes="36px"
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
                        <Package className="h-4 w-4" aria-hidden="true" />
                      </span>
                    )}
                  </span>
                  <span
                    className={cn(
                      'max-w-[10rem] truncate',
                      variant.is_active ? undefined : 'text-muted-foreground',
                    )}
                  >
                    {label}
                  </span>
                  {variant.is_active ? null : (
                    <span
                      aria-hidden="true"
                      title={t('admin.inactive')}
                      className="h-2 w-2 shrink-0 rounded-full bg-muted-foreground"
                    />
                  )}
                </button>
                <TabRemoveButton
                  label={t('admin.variantDelete')}
                  onClick={() => void removeVariant(variant.id)}
                  disabled={busyVariantId === variant.id}
                />
              </div>
            );
          })}

          {drafts.map((entry) => {
            const key = `${DRAFT_PREFIX}${entry.key}`;
            const active = selected === key;
            const label = entry.draft.nameId.trim() || t('admin.newVariantTab');

            return (
              <div key={entry.key} className="relative">
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelected(key)}
                  title={label}
                  className={cn(tabClass(active), 'pr-8')}
                >
                  <span className="grid h-9 w-9 place-items-center rounded bg-muted text-muted-foreground">
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="max-w-[10rem] truncate">{label}</span>
                </button>
                <TabRemoveButton
                  label={t('admin.removeDraftVariant')}
                  onClick={() => removeDraftVariant(entry.key)}
                />
              </div>
            );
          })}

          <Button type="button" size="sm" variant="outline" onClick={addDraftVariant}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('admin.addVariant')}
          </Button>
        </div>

        {variants.length > 0 ? (
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="px-2"
              onClick={() => stepVariant(-1)}
              aria-label={t('admin.previousVariant')}
              title={t('admin.previousVariant')}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="px-2"
              onClick={() => stepVariant(1)}
              aria-label={t('admin.nextVariant')}
              title={t('admin.nextVariant')}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        ) : null}
      </div>


      {/* Panels stay mounted (hidden when inactive) so unsaved input in the main
          product and in every variant/draft survives switching tabs. */}
      <div className={selected === 'main' ? undefined : 'hidden'}>
        <MainProductPanel
          key={current.id}
          product={current}
          categories={categories}
          language={language}
          merchandisingAvailable={merchandisingAvailable}
          hasVariants={variants.length > 0}
          onSaved={handleMainSaved}
          onImagesChange={handleProductImagesChange}
        />
      </div>

      {variants.map((variant, index) => (
        <div key={variant.id} className={selected === variant.id ? undefined : 'hidden'}>
          <VariantPanel
            variant={variant}
            variantDetailsAvailable={variantDetailsAvailable}
            onSaved={handleVariantSaved}
            onDeleted={handleVariantDeleted}
            onMoveUp={() => moveVariant(index, -1)}
            onMoveDown={() => moveVariant(index, 1)}
            canMoveUp={index > 0}
            canMoveDown={index < variants.length - 1}
          />
        </div>
      ))}

      {drafts.map((entry) => (
        <div
          key={entry.key}
          className={selected === `${DRAFT_PREFIX}${entry.key}` ? undefined : 'hidden'}
        >
          <DraftVariantPanel
            draftKey={entry.key}
            product={current}
            variantDetailsAvailable={variantDetailsAvailable}
            draft={entry.draft}
            images={entry.images}
            onChangeDraft={updateDraft}
            onChangeImages={updateDraftImages}
            onCreated={handleDraftCreated}
          />
        </div>
      ))}
    </section>
  );
}


interface MainDraft {
  nameId: string;
  brand: string;
  categoryId: string;
  materialType: string;
  sku: string;
  descriptionId: string;
  unit: ProductUnit;
  price: string;
  compareAtPrice: string;
  stock: string;
  minOrder: string;
  isActive: boolean;
  isVisible: boolean;
}

function mainDraftFrom(product: Product): MainDraft {
  return {
    nameId: product.name_id,
    brand: product.brand ?? '',
    categoryId: product.category_id,
    materialType: product.material_type ?? '',
    sku: product.sku,
    descriptionId: product.description_id ?? '',
    unit: product.unit,
    price: String(product.price),
    compareAtPrice:
      product.compare_at_price === null || product.compare_at_price === undefined
        ? ''
        : String(product.compare_at_price),
    stock: String(product.stock),
    minOrder: String(product.min_order),
    isActive: product.is_active,
    isVisible: product.is_visible !== false,
  };
}

function sortProductImages(images: ProductImage[]): ProductImage[] {
  return [...images].sort(
    (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order,
  );
}

function MainProductPanel({
  product,
  categories,
  language,
  merchandisingAvailable,
  hasVariants,
  onSaved,
  onImagesChange,
}: {
  product: Product;
  categories: Category[];
  language: AppLanguage;
  merchandisingAvailable: boolean;
  hasVariants: boolean;
  onSaved: (product: Product) => void;
  onImagesChange?: (images: ProductImage[]) => void;
}) {
  const { t } = useTranslation();

  const [draft, setDraft] = useState<MainDraft>(() => mainDraftFrom(product));
  const [categoryOptions, setCategoryOptions] = useState<Category[]>(categories);
  const [images, setImages] = useState<ProductImage[]>(() =>
    sortProductImages(product.product_images ?? []),
  );
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  function patch(next: Partial<MainDraft>) {
    setDraft((current) => ({ ...current, ...next }));
  }

  function handleCategoryCreated(category: Category) {
    setCategoryOptions((current) =>
      current.some((item) => item.id === category.id) ? current : [...current, category],
    );
    patch({ categoryId: category.id });
  }

  function validate(): string | null {
    if (draft.nameId.trim().length < 3) return t('validation.nameMin');
    if (draft.brand.trim().length > 60) return t('validation.brandMax');
    if (draft.materialType.trim().length > 60) return t('validation.materialMax');
    if (draft.descriptionId.length > 2000) return t('validation.descriptionMax2000');
    if (!/^[A-Z0-9._-]{2,40}$/.test(draft.sku.trim().toUpperCase())) {
      return t('validation.skuInvalid');
    }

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

  async function handleSave() {
    if (isSaving) return;
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSaving(true);
    setError(null);

    try {
      const name = draft.nameId.trim();
      const saved = await apiFetch<Product>('/api/admin/products', {
        method: 'PATCH',
        body: JSON.stringify({
          productId: product.id,
          categoryId: draft.categoryId,
          sku: draft.sku.trim().toUpperCase(),
          nameId: name,
          nameEn: name,
          descriptionId: draft.descriptionId.trim() === '' ? null : draft.descriptionId.trim(),
          brand: draft.brand.trim() === '' ? null : draft.brand.trim(),
          unit: draft.unit,
          isActive: draft.isActive,
          ...(merchandisingAvailable
            ? {
                materialType: draft.materialType.trim() === '' ? null : draft.materialType.trim(),
                isVisible: draft.isVisible,
              }
            : {}),
          ...(hasVariants
            ? {}
            : {
                price: Number(draft.price),
                compareAtPrice:
                  draft.compareAtPrice.trim() === '' ? null : Number(draft.compareAtPrice),
                stock: Number(draft.stock),
                minOrder: Number(draft.minOrder),
              }),
        }),
      });
      setDraft(mainDraftFrom(saved));
      onSaved(saved);
      toast.success(t('admin.saved'));
    } catch (saveError) {
      setError(resolveApiError(saveError, t));
    } finally {
      setIsSaving(false);
    }
  }


  return (
    <div className="surface-card space-y-5 p-5">
      <div className="space-y-1">
        <h3 className="text-sm font-semibold">{t('admin.mainProductTab')}</h3>
        <p className="text-xs text-muted-foreground">{t('admin.formSectionInfo')}</p>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium">{t('admin.productImages')}</p>
          <Badge variant="outline">
            {t('admin.imageCount', { count: images.length, max: PRODUCT_IMAGE_MAX_COUNT })}
          </Badge>
          <AdminProductImageManager
            product={{ ...product, product_images: images }}
            onImagesChange={(_, next) => {
              const sorted = sortProductImages(next);
              setImages(sorted);
              onImagesChange?.(sorted);
            }}
          />
        </div>
        <p className="text-xs text-muted-foreground">{t('admin.productImagesHint')}</p>
        {images.length > 0 ? (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {images.map((image) => (
              <li
                key={image.id}
                className="relative aspect-square overflow-hidden rounded-md border border-border bg-muted"
              >
                <Image
                  src={image.url}
                  alt={image.alt ?? product.name_id}
                  fill
                  sizes="(max-width: 640px) 30vw, 140px"
                  loading="eager"
                  className="object-cover"
                />
                {image.is_primary ? (
                  <span className="absolute left-1 top-1">
                    <Badge>{t('admin.imagePrimary')}</Badge>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="md:col-span-2">
          <Label htmlFor="detail-product-name" required>
            {t('admin.productName')}
          </Label>
          <Input
            id="detail-product-name"
            value={draft.nameId}
            onChange={(event) => patch({ nameId: event.target.value })}
            maxLength={120}
          />
        </div>
        <div>
          <Label htmlFor="detail-product-brand">{t('admin.productBrand')}</Label>
          <Input
            id="detail-product-brand"
            value={draft.brand}
            onChange={(event) => patch({ brand: event.target.value })}
            maxLength={60}
          />
        </div>
        <div>
          <Label htmlFor="detail-product-category" required>
            {t('admin.productCategory')}
          </Label>
          <CategoryPicker
            id="detail-product-category"
            categories={categoryOptions}
            value={draft.categoryId}
            onChange={(categoryId) => patch({ categoryId })}
            onCategoryCreated={handleCategoryCreated}
            language={language}
            disabled={isSaving}
          />
        </div>
        <div>
          <Label htmlFor="detail-product-sku" required>
            {t('admin.productSku')}
          </Label>
          <Input
            id="detail-product-sku"
            value={draft.sku}
            onChange={(event) => patch({ sku: event.target.value.toUpperCase() })}
            className="uppercase"
          />
        </div>
        <div>
          <Label htmlFor="detail-product-unit" required>
            {t('admin.productUnit')}
          </Label>
          <Select
            id="detail-product-unit"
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
        {merchandisingAvailable ? (
          <div className="md:col-span-2">
            <Label htmlFor="detail-product-material">{t('admin.productMaterialType')}</Label>
            <Input
              id="detail-product-material"
              value={draft.materialType}
              onChange={(event) => patch({ materialType: event.target.value })}
              placeholder={t('admin.productMaterialTypePlaceholder')}
              maxLength={60}
            />
          </div>
        ) : null}
        <div className="md:col-span-2">
          <Label htmlFor="detail-product-desc">{t('admin.productDescriptionId')}</Label>
          <Textarea
            id="detail-product-desc"
            rows={3}
            value={draft.descriptionId}
            onChange={(event) => patch({ descriptionId: event.target.value })}
            maxLength={2000}
          />
        </div>
      </div>


      {hasVariants ? (
        <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
          {t('admin.productPriceDerivedHint')}
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground md:col-span-2">
            {t('admin.productPriceSection')}
          </h4>
          <div>
            <Label htmlFor="detail-product-price" required>
              {t('admin.price')}
            </Label>
            <Input
              id="detail-product-price"
              type="number"
              min={0}
              step={1000}
              inputMode="numeric"
              value={draft.price}
              onChange={(event) => patch({ price: event.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="detail-product-compare">{t('admin.compareAtPrice')}</Label>
            <Input
              id="detail-product-compare"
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
            <Label htmlFor="detail-product-stock" required>
              {t('admin.stock')}
            </Label>
            <Input
              id="detail-product-stock"
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              value={draft.stock}
              onChange={(event) => patch({ stock: event.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="detail-product-min-order" required>
              {t('admin.minOrder')}
            </Label>
            <Input
              id="detail-product-min-order"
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

      <div className="flex flex-wrap items-center gap-5">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={draft.isActive}
            onChange={(event) => patch({ isActive: event.target.checked })}
            className="h-4 w-4 accent-primary"
          />
          {t('admin.productActiveLabel')}
        </label>
        {merchandisingAvailable ? (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.isVisible}
              onChange={(event) => patch({ isVisible: event.target.checked })}
              className="h-4 w-4 accent-primary"
            />
            {t('admin.productVisibleLabel')}
          </label>
        ) : null}
      </div>

      <FieldError message={error} />

      <Button type="button" onClick={() => void handleSave()} isLoading={isSaving}>
        <Save className="h-4 w-4" aria-hidden="true" />
        {t('common.save')}
      </Button>
    </div>
  );
}


function VariantPanel({
  variant,
  variantDetailsAvailable,
  onSaved,
  onDeleted,
  onMoveUp,
  onMoveDown,
  canMoveUp,
  canMoveDown,
}: {
  variant: ProductVariant;
  variantDetailsAvailable: boolean;
  onSaved: (variant: ProductVariant) => void;
  onDeleted: (variantId: string) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
}) {
  const { t } = useTranslation();

  const [draft, setDraft] = useState<VariantFormDraft>(() => variantDraftFrom(variant));
  const [requirePrice] = useState(() => variant.price !== null && variant.price !== undefined);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isTogglingActive, setIsTogglingActive] = useState(false);
  const idPrefix = `variant-${variant.id}`;

  function patch(next: Partial<VariantFormDraft>) {
    setDraft((current) => ({ ...current, ...next }));
  }

  /**
   * Active/inactive is applied immediately (own PATCH) so the owner can hide an
   * out-of-stock variant without waiting for — or losing — other unsaved edits.
   */
  async function handleToggleActive() {
    if (isTogglingActive || isSaving || isDeleting) return;
    const next = !draft.isActive;

    setIsTogglingActive(true);
    setError(null);
    try {
      const saved = await apiFetch<ProductVariant>('/api/admin/products/variants', {
        method: 'PATCH',
        body: JSON.stringify({ variantId: variant.id, isActive: next }),
      });
      setDraft((current) => ({ ...current, isActive: next }));
      onSaved({ ...variant, ...saved });
      toast.success(next ? t('admin.variantActivated') : t('admin.variantDeactivated'));
    } catch (toggleError) {
      setError(resolveApiError(toggleError, t));
    } finally {
      setIsTogglingActive(false);
    }
  }

  async function handleSave() {
    if (isSaving) return;

    const validationError = validateVariantDraft(draft, t, { requirePrice });
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSaving(true);
    setError(null);

    try {
      const payload = variantPayloadFromDraft(draft);
      const saved = await apiFetch<ProductVariant>('/api/admin/products/variants', {
        method: 'PATCH',
        body: JSON.stringify({
          variantId: variant.id,
          ...payload,
          // Variants that inherited the product price keep it when left blank.
          ...(draft.price.trim() === '' ? { price: null } : {}),
        }),
      });
      setDraft(variantDraftFrom(saved));
      onSaved(saved);
      toast.success(t('admin.variantUpdated'));
    } catch (saveError) {
      setError(resolveApiError(saveError, t));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete() {
    if (isDeleting) return;
    if (!window.confirm(t('admin.variantDeleteConfirm'))) return;

    setIsDeleting(true);
    setError(null);
    try {
      await apiFetch<{ variantId: string }>('/api/admin/products/variants', {
        method: 'DELETE',
        body: JSON.stringify({ variantId: variant.id }),
      });
      toast.success(t('admin.variantDeleted'));
      onDeleted(variant.id);
    } catch (deleteError) {
      setError(resolveApiError(deleteError, t));
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="surface-card space-y-5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold">{t('admin.editVariant')}</h3>
          <p className="text-xs text-muted-foreground">{t('admin.variantSectionHint')}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="px-2"
            onClick={onMoveUp}
            disabled={!canMoveUp || isSaving || isDeleting}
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
            onClick={onMoveDown}
            disabled={!canMoveDown || isSaving || isDeleting}
            aria-label={t('admin.moveVariantDown')}
            title={t('admin.moveVariantDown')}
          >
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            onClick={() => void handleDelete()}
            disabled={isSaving || isDeleting}
            isLoading={isDeleting}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {t('admin.variantDelete')}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-border bg-secondary/30 px-3 py-2">
        <button
          type="button"
          role="switch"
          aria-checked={draft.isActive}
          aria-label={t('admin.variantActiveLabel')}
          onClick={() => void handleToggleActive()}
          disabled={isSaving || isDeleting || isTogglingActive}
          className={cn(
            'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60',
            draft.isActive ? 'bg-primary' : 'bg-muted-foreground/35',
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              'inline-block h-5 w-5 transform rounded-full bg-background shadow transition-transform',
              draft.isActive ? 'translate-x-[22px]' : 'translate-x-0.5',
            )}
          />
        </button>
        <span className="text-sm font-medium">
          {draft.isActive ? t('admin.active') : t('admin.inactive')}
        </span>
        <span className="text-xs text-muted-foreground">{t('admin.variantActiveHint')}</span>
      </div>

      <AdminVariantImageGrid
        variantId={variant.id}
        images={variant.variant_images ?? []}
        onImagesChange={(nextImages) => {
          onSaved({ ...variant, variant_images: nextImages });
        }}
      />


      <div className="grid gap-4 md:grid-cols-2">
        <div className="md:col-span-2">
          <Label htmlFor={`${idPrefix}-name`} required>
            {t('admin.variantNameId')}
          </Label>
          <Input
            id={`${idPrefix}-name`}
            value={draft.nameId}
            onChange={(event) => patch({ nameId: event.target.value })}
            placeholder={t('admin.variantNamePlaceholder')}
            maxLength={40}
          />
        </div>
        <div>
          <Label htmlFor={`${idPrefix}-sku`}>{t('admin.variantSku')}</Label>
          <Input
            id={`${idPrefix}-sku`}
            value={draft.sku}
            onChange={(event) => patch({ sku: event.target.value.toUpperCase() })}
            className="uppercase"
          />
          <p className="mt-1 text-xs text-muted-foreground">{t('admin.variantSkuHint')}</p>
        </div>
        <div>
          <Label htmlFor={`${idPrefix}-price`} required>
            {t('admin.variantPrice')}
          </Label>
          <Input
            id={`${idPrefix}-price`}
            type="number"
            min={0}
            step={1000}
            inputMode="numeric"
            value={draft.price}
            onChange={(event) => patch({ price: event.target.value })}
            placeholder={t('admin.variantPricePlaceholder')}
          />
          <p className="mt-1 text-xs text-muted-foreground">{t('admin.variantPriceHint')}</p>
        </div>
        {variantDetailsAvailable ? (
          <div>
            <Label htmlFor={`${idPrefix}-compare`}>{t('admin.variantComparePrice')}</Label>
            <Input
              id={`${idPrefix}-compare`}
              type="number"
              min={0}
              step={1000}
              inputMode="numeric"
              placeholder="-"
              value={draft.comparePrice}
              onChange={(event) => patch({ comparePrice: event.target.value })}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              {t('admin.variantComparePriceHint')}
            </p>
          </div>
        ) : null}
        <div>
          <Label htmlFor={`${idPrefix}-stock`} required>
            {t('admin.variantStock')}
          </Label>
          <Input
            id={`${idPrefix}-stock`}
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={draft.stock}
            onChange={(event) => patch({ stock: event.target.value })}
          />
          <p className="mt-1 text-xs text-muted-foreground">
            {Number(draft.stock) > 0 ? t('products.inStock') : t('products.outOfStock')}
          </p>
        </div>
        {variantDetailsAvailable ? (
          <div>
            <Label htmlFor={`${idPrefix}-min-order`} required>
              {t('admin.variantMinOrder')}
            </Label>
            <Input
              id={`${idPrefix}-min-order`}
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              value={draft.minOrder}
              onChange={(event) => patch({ minOrder: event.target.value })}
            />
          </div>
        ) : null}
        {variantDetailsAvailable ? (
          <div className="md:col-span-2">
            <Label htmlFor={`${idPrefix}-desc`}>{t('admin.variantDescription')}</Label>
            <Textarea
              id={`${idPrefix}-desc`}
              rows={2}
              value={draft.description}
              onChange={(event) => patch({ description: event.target.value })}
              placeholder={t('admin.variantDescriptionPlaceholder')}
              maxLength={2000}
            />
          </div>
        ) : null}
      </div>

      <FieldError message={error} />

      <Button type="button" onClick={() => void handleSave()} isLoading={isSaving}>
        <Save className="h-4 w-4" aria-hidden="true" />
        {t('common.save')}
      </Button>
    </div>
  );
}


function DraftVariantPanel({
  draftKey,
  product,
  variantDetailsAvailable,
  draft,
  images,
  onChangeDraft,
  onChangeImages,
  onCreated,
}: {
  draftKey: string;
  product: Product;
  variantDetailsAvailable: boolean;
  draft: VariantFormDraft;
  images: PendingImage[];
  onChangeDraft: (key: string, patch: Partial<VariantFormDraft>) => void;
  onChangeImages: (key: string, images: PendingImage[]) => void;
  onCreated: (key: string, variant: ProductVariant) => void;
}) {
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const idPrefix = `draft-variant-${draftKey}`;

  function patch(next: Partial<VariantFormDraft>) {
    onChangeDraft(draftKey, next);
  }

  async function handleCreate() {
    if (isSaving) return;

    const validationError = validateVariantDraft(draft, t);
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSaving(true);
    setError(null);

    let created: ProductVariant;
    try {
      created = await apiFetch<ProductVariant>('/api/admin/products/variants', {
        method: 'POST',
        body: JSON.stringify({
          productId: product.id,
          ...variantPayloadFromDraft(draft),
        }),
      });
    } catch (createError) {
      setError(resolveApiError(createError, t));
      setIsSaving(false);
      return;
    }

    let uploaded = created.variant_images ?? [];
    try {
      for (let index = 0; index < images.length; index += 1) {
        const form = new FormData();
        form.append('variantId', created.id);
        form.append('file', images[index].file);
        if (index === 0) form.append('isPrimary', 'true');
        const result = await apiFetchForm<{ images: typeof uploaded }>(
          '/api/admin/products/variants/images',
          form,
        );
        uploaded = result.images;
      }
    } catch (uploadError) {
      const message = resolveApiError(uploadError, t);
      toast.error(t('admin.partialSaveError', { message }));
      onCreated(draftKey, created);
      setIsSaving(false);
      return;
    }

    toast.success(t('admin.variantCreated'));
    onCreated(draftKey, { ...created, variant_images: uploaded });
    setIsSaving(false);
  }

  return (
    <div className="surface-card space-y-5 border-primary/40 p-5">
      <div className="space-y-1">
        <h3 className="text-sm font-semibold">{t('admin.newVariantTab')}</h3>
        <p className="text-xs text-muted-foreground">{t('admin.draftVariantHint')}</p>
      </div>

      <AdminImagePicker
        label={t('admin.variantImages')}
        images={images}
        onChange={(nextImages) => onChangeImages(draftKey, nextImages)}
      />


      <div className="grid gap-4 md:grid-cols-2">
        <div className="md:col-span-2">
          <Label htmlFor={`${idPrefix}-name`} required>
            {t('admin.variantNameId')}
          </Label>
          <Input
            id={`${idPrefix}-name`}
            value={draft.nameId}
            onChange={(event) => patch({ nameId: event.target.value })}
            placeholder={t('admin.variantNamePlaceholder')}
            maxLength={40}
          />
        </div>
        <div>
          <Label htmlFor={`${idPrefix}-sku`}>{t('admin.variantSku')}</Label>
          <Input
            id={`${idPrefix}-sku`}
            value={draft.sku}
            onChange={(event) => patch({ sku: event.target.value.toUpperCase() })}
            placeholder={`${product.sku}-VARIAN`}
            className="uppercase"
          />
          <p className="mt-1 text-xs text-muted-foreground">{t('admin.variantSkuHint')}</p>
        </div>
        <div>
          <Label htmlFor={`${idPrefix}-price`} required>
            {t('admin.variantPrice')}
          </Label>
          <Input
            id={`${idPrefix}-price`}
            type="number"
            min={0}
            step={1000}
            inputMode="numeric"
            value={draft.price}
            onChange={(event) => patch({ price: event.target.value })}
            placeholder={t('admin.variantPricePlaceholder')}
          />
        </div>
        {variantDetailsAvailable ? (
          <div>
            <Label htmlFor={`${idPrefix}-compare`}>{t('admin.variantComparePrice')}</Label>
            <Input
              id={`${idPrefix}-compare`}
              type="number"
              min={0}
              step={1000}
              inputMode="numeric"
              placeholder="-"
              value={draft.comparePrice}
              onChange={(event) => patch({ comparePrice: event.target.value })}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              {t('admin.variantComparePriceHint')}
            </p>
          </div>
        ) : null}
        <div>
          <Label htmlFor={`${idPrefix}-stock`} required>
            {t('admin.variantStock')}
          </Label>
          <Input
            id={`${idPrefix}-stock`}
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={draft.stock}
            onChange={(event) => patch({ stock: event.target.value })}
          />
          <p className="mt-1 text-xs text-muted-foreground">
            {Number(draft.stock) > 0 ? t('products.inStock') : t('products.outOfStock')}
          </p>
        </div>
        {variantDetailsAvailable ? (
          <div>
            <Label htmlFor={`${idPrefix}-min-order`} required>
              {t('admin.variantMinOrder')}
            </Label>
            <Input
              id={`${idPrefix}-min-order`}
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              value={draft.minOrder}
              onChange={(event) => patch({ minOrder: event.target.value })}
            />
          </div>
        ) : null}
        {variantDetailsAvailable ? (
          <div className="md:col-span-2">
            <Label htmlFor={`${idPrefix}-desc`}>{t('admin.variantDescription')}</Label>
            <Textarea
              id={`${idPrefix}-desc`}
              rows={2}
              value={draft.description}
              onChange={(event) => patch({ description: event.target.value })}
              placeholder={t('admin.variantDescriptionPlaceholder')}
              maxLength={2000}
            />
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-border bg-secondary/30 px-3 py-2">
        <button
          type="button"
          role="switch"
          aria-checked={draft.isActive}
          aria-label={t('admin.variantActiveLabel')}
          onClick={() => patch({ isActive: !draft.isActive })}
          className={cn(
            'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            draft.isActive ? 'bg-primary' : 'bg-muted-foreground/35',
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              'inline-block h-5 w-5 transform rounded-full bg-background shadow transition-transform',
              draft.isActive ? 'translate-x-[22px]' : 'translate-x-0.5',
            )}
          />
        </button>
        <span className="text-sm font-medium">
          {draft.isActive ? t('admin.active') : t('admin.inactive')}
        </span>
        <span className="text-xs text-muted-foreground">{t('admin.variantActiveHint')}</span>
      </div>

      <FieldError message={error} />

      <Button type="button" onClick={() => void handleCreate()} isLoading={isSaving}>
        <Plus className="h-4 w-4" aria-hidden="true" />
        {t('admin.addVariant')}
      </Button>
    </div>
  );
}


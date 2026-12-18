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
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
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
  const router = useRouter();

  const [current, setCurrent] = useState(product);
  const [variants, setVariants] = useState<ProductVariant[]>(() =>
    sortVariants(product.product_variants ?? []),
  );
  const [selected, setSelected] = useState<string>('main');

  useEffect(() => {
    setCurrent(product);
    setVariants(sortVariants(product.product_variants ?? []));
  }, [product]);

  const selectedVariant =
    selected === 'main' || selected === 'new'
      ? null
      : (variants.find((variant) => variant.id === selected) ?? null);

  useEffect(() => {
    if (selected !== 'main' && selected !== 'new' && !selectedVariant) setSelected('main');
  }, [selected, selectedVariant]);

  const categoryName = current.category
    ? localized(language, current.category.name_id, current.category.name_en)
    : null;

  function commitVariants(next: ProductVariant[]) {
    const sorted = sortVariants(next);
    setVariants(sorted);
    setCurrent((previous) => ({ ...previous, product_variants: sorted }));
    router.refresh();
  }

  function handleMainSaved(saved: Product) {
    setCurrent(saved);
    setVariants(sortVariants(saved.product_variants ?? []));
    router.refresh();
  }

  function handleVariantSaved(saved: ProductVariant) {
    commitVariants(variants.map((variant) => (variant.id === saved.id ? saved : variant)));
  }

  function handleVariantCreated(saved: ProductVariant) {
    commitVariants([...variants, saved]);
    setSelected(saved.id);
  }

  function handleVariantDeleted(variantId: string) {
    commitVariants(variants.filter((variant) => variant.id !== variantId));
    setSelected('main');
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
              <button
                key={variant.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelected(variant.id)}
                title={label}
                className={tabClass(active)}
              >
                <span className="relative block h-9 w-9 shrink-0 overflow-hidden rounded bg-muted">
                  {thumb ? (
                    <Image src={thumb} alt="" fill sizes="36px" className="object-cover" />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0"
                      style={{ backgroundColor: variant.color_hex ?? '#e5e7eb' }}
                    />
                  )}
                </span>
                <span className="max-w-[10rem] truncate">{label}</span>
                {variant.is_active ? null : (
                  <span
                    aria-hidden="true"
                    title={t('admin.inactive')}
                    className="h-2 w-2 shrink-0 rounded-full bg-muted-foreground"
                  />
                )}
              </button>
            );
          })}

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setSelected('new')}
            aria-pressed={selected === 'new'}
          >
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


      {selected === 'main' ? (
        <MainProductPanel
          key={current.id}
          product={current}
          categories={categories}
          language={language}
          merchandisingAvailable={merchandisingAvailable}
          hasVariants={variants.length > 0}
          onSaved={handleMainSaved}
        />
      ) : null}

      {selected === 'new' ? (
        <NewVariantPanel
          product={current}
          variantDetailsAvailable={variantDetailsAvailable}
          onCreated={handleVariantCreated}
          onCancel={() => setSelected('main')}
        />
      ) : null}

      {selectedVariant ? (
        <VariantPanel
          key={selectedVariant.id}
          variant={selectedVariant}
          variantDetailsAvailable={variantDetailsAvailable}
          onSaved={handleVariantSaved}
          onDeleted={handleVariantDeleted}
          onMoveUp={() => moveVariant(variants.findIndex((v) => v.id === selectedVariant.id), -1)}
          onMoveDown={() => moveVariant(variants.findIndex((v) => v.id === selectedVariant.id), 1)}
          canMoveUp={variants.findIndex((v) => v.id === selectedVariant.id) > 0}
          canMoveDown={
            variants.findIndex((v) => v.id === selectedVariant.id) < variants.length - 1
          }
        />
      ) : null}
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
}: {
  product: Product;
  categories: Category[];
  language: AppLanguage;
  merchandisingAvailable: boolean;
  hasVariants: boolean;
  onSaved: (product: Product) => void;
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
            onImagesChange={(_, next) => setImages(sortProductImages(next))}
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

  function patch(next: Partial<VariantFormDraft>) {
    setDraft((current) => ({ ...current, ...next }));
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

      <AdminVariantImageGrid
        variantId={variant.id}
        images={variant.variant_images ?? []}
        onImagesChange={(nextImages) => {
          onSaved({ ...variant, variant_images: nextImages });
        }}
      />


      <div className="grid gap-4 md:grid-cols-2">
        <div className="md:col-span-2">
          <Label htmlFor="variant-detail-name" required>
            {t('admin.variantNameId')}
          </Label>
          <Input
            id="variant-detail-name"
            value={draft.nameId}
            onChange={(event) => patch({ nameId: event.target.value })}
            placeholder={t('admin.variantNamePlaceholder')}
            maxLength={40}
          />
        </div>
        <div>
          <Label htmlFor="variant-detail-sku">{t('admin.variantSku')}</Label>
          <Input
            id="variant-detail-sku"
            value={draft.sku}
            onChange={(event) => patch({ sku: event.target.value.toUpperCase() })}
            className="uppercase"
          />
          <p className="mt-1 text-xs text-muted-foreground">{t('admin.variantSkuHint')}</p>
        </div>
        <div>
          <Label htmlFor="variant-detail-color">{t('admin.variantColor')}</Label>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={draft.colorHex === '' ? '#1f2937' : draft.colorHex}
              onChange={(event) => patch({ colorHex: event.target.value })}
              aria-label={t('admin.variantColor')}
              className="h-10 w-12 cursor-pointer rounded-md border border-input bg-background p-1"
            />
            <Input
              id="variant-detail-color"
              value={draft.colorHex}
              onChange={(event) => patch({ colorHex: event.target.value })}
              placeholder="-"
              maxLength={7}
              className="flex-1 font-mono"
            />
          </div>
        </div>
        <div>
          <Label htmlFor="variant-detail-price" required>
            {t('admin.variantPrice')}
          </Label>
          <Input
            id="variant-detail-price"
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
            <Label htmlFor="variant-detail-compare">{t('admin.variantComparePrice')}</Label>
            <Input
              id="variant-detail-compare"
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
          <Label htmlFor="variant-detail-stock" required>
            {t('admin.variantStock')}
          </Label>
          <Input
            id="variant-detail-stock"
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={draft.stock}
            onChange={(event) => patch({ stock: event.target.value })}
          />
        </div>
        {variantDetailsAvailable ? (
          <div>
            <Label htmlFor="variant-detail-min-order" required>
              {t('admin.variantMinOrder')}
            </Label>
            <Input
              id="variant-detail-min-order"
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
            <Label htmlFor="variant-detail-desc">{t('admin.variantDescription')}</Label>
            <Textarea
              id="variant-detail-desc"
              rows={2}
              value={draft.description}
              onChange={(event) => patch({ description: event.target.value })}
              placeholder={t('admin.variantDescriptionPlaceholder')}
              maxLength={2000}
            />
          </div>
        ) : null}
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={draft.isActive}
          onChange={(event) => patch({ isActive: event.target.checked })}
          className="h-4 w-4 accent-primary"
        />
        {t('admin.variantActiveLabel')}
      </label>

      <FieldError message={error} />

      <Button type="button" onClick={() => void handleSave()} isLoading={isSaving}>
        <Save className="h-4 w-4" aria-hidden="true" />
        {t('common.save')}
      </Button>
    </div>
  );
}


function NewVariantPanel({
  product,
  variantDetailsAvailable,
  onCreated,
  onCancel,
}: {
  product: Product;
  variantDetailsAvailable: boolean;
  onCreated: (variant: ProductVariant) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();

  const [draft, setDraft] = useState<VariantFormDraft>(() => emptyVariantDraft());
  const [images, setImages] = useState<PendingImage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  function patch(next: Partial<VariantFormDraft>) {
    setDraft((current) => ({ ...current, ...next }));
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
      onCreated(created);
      setIsSaving(false);
      return;
    }

    images.forEach((image) => URL.revokeObjectURL(image.previewUrl));
    toast.success(t('admin.variantCreated'));
    onCreated({ ...created, variant_images: uploaded });
    setIsSaving(false);
  }

  return (
    <div className="surface-card space-y-5 border-primary/40 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold">{t('admin.newVariantTab')}</h3>
          <p className="text-xs text-muted-foreground">{t('admin.variantSectionHint')}</p>
        </div>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel} disabled={isSaving}>
          {t('admin.cancelEdit')}
        </Button>
      </div>

      <AdminImagePicker label={t('admin.variantImages')} images={images} onChange={setImages} />


      <div className="grid gap-4 md:grid-cols-2">
        <div className="md:col-span-2">
          <Label htmlFor="new-variant-name" required>
            {t('admin.variantNameId')}
          </Label>
          <Input
            id="new-variant-name"
            value={draft.nameId}
            onChange={(event) => patch({ nameId: event.target.value })}
            placeholder={t('admin.variantNamePlaceholder')}
            maxLength={40}
          />
        </div>
        <div>
          <Label htmlFor="new-variant-sku">{t('admin.variantSku')}</Label>
          <Input
            id="new-variant-sku"
            value={draft.sku}
            onChange={(event) => patch({ sku: event.target.value.toUpperCase() })}
            placeholder={`${product.sku}-VARIAN`}
            className="uppercase"
          />
          <p className="mt-1 text-xs text-muted-foreground">{t('admin.variantSkuHint')}</p>
        </div>
        <div>
          <Label htmlFor="new-variant-color">{t('admin.variantColor')}</Label>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={draft.colorHex === '' ? '#1f2937' : draft.colorHex}
              onChange={(event) => patch({ colorHex: event.target.value })}
              aria-label={t('admin.variantColor')}
              className="h-10 w-12 cursor-pointer rounded-md border border-input bg-background p-1"
            />
            <Input
              id="new-variant-color"
              value={draft.colorHex}
              onChange={(event) => patch({ colorHex: event.target.value })}
              placeholder="-"
              maxLength={7}
              className="flex-1 font-mono"
            />
          </div>
        </div>
        <div>
          <Label htmlFor="new-variant-price" required>
            {t('admin.variantPrice')}
          </Label>
          <Input
            id="new-variant-price"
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
            <Label htmlFor="new-variant-compare">{t('admin.variantComparePrice')}</Label>
            <Input
              id="new-variant-compare"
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
          <Label htmlFor="new-variant-stock" required>
            {t('admin.variantStock')}
          </Label>
          <Input
            id="new-variant-stock"
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={draft.stock}
            onChange={(event) => patch({ stock: event.target.value })}
          />
        </div>
        {variantDetailsAvailable ? (
          <div>
            <Label htmlFor="new-variant-min-order" required>
              {t('admin.variantMinOrder')}
            </Label>
            <Input
              id="new-variant-min-order"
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
            <Label htmlFor="new-variant-desc">{t('admin.variantDescription')}</Label>
            <Textarea
              id="new-variant-desc"
              rows={2}
              value={draft.description}
              onChange={(event) => patch({ description: event.target.value })}
              placeholder={t('admin.variantDescriptionPlaceholder')}
              maxLength={2000}
            />
          </div>
        ) : null}
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={draft.isActive}
          onChange={(event) => patch({ isActive: event.target.checked })}
          className="h-4 w-4 accent-primary"
        />
        {t('admin.variantActiveLabel')}
      </label>

      <FieldError message={error} />

      <Button type="button" onClick={() => void handleCreate()} isLoading={isSaving}>
        <Plus className="h-4 w-4" aria-hidden="true" />
        {t('admin.addVariant')}
      </Button>
    </div>
  );
}


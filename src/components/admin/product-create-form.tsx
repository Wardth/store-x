'use client';

import { Check, PackageSearch, Save, X } from 'lucide-react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/feedback';
import { FieldError, Input, Label, Select, Textarea } from '@/components/ui/input';
import type { AppLanguage } from '@/i18n/config';
import { apiFetch, resolveApiError } from '@/lib/api-client';
import { localized } from '@/lib/localized';
import { PRODUCT_UNITS } from '@/lib/product-units';
import { searchReferenceCatalog, type ReferenceProduct } from '@/lib/reference-catalog';
import { skuPreview } from '@/lib/sku';
import { cn } from '@/lib/utils';
import type { Category, Product, ProductUnit } from '@/types';

type Translate = (key: string, options?: Record<string, unknown>) => string;

interface ProductDraft {
  categoryId: string;
  sku: string;
  nameId: string;
  nameEn: string;
  descriptionId: string;
  descriptionEn: string;
  price: string;
  compareAtPrice: string;
  costPrice: string;
  unit: ProductUnit;
  priceUnit: '' | ProductUnit;
  stockUnit: '' | ProductUnit;
  stock: string;
  minOrder: string;
  lowStockThreshold: string;
  brand: string;
  materialType: string;
  isActive: boolean;
  isVisible: boolean;
  isFeatured: boolean;
}

function emptyDraft(categoryId: string): ProductDraft {
  return {
    categoryId,
    sku: '',
    nameId: '',
    nameEn: '',
    descriptionId: '',
    descriptionEn: '',
    price: '',
    compareAtPrice: '',
    costPrice: '',
    unit: 'unit',
    priceUnit: '',
    stockUnit: '',
    stock: '0',
    minOrder: '1',
    lowStockThreshold: '10',
    brand: '',
    materialType: '',
    isActive: true,
    isVisible: true,
    isFeatured: false,
  };
}

function findCategory(categories: Category[], reference: ReferenceProduct): Category | null {
  const needle = reference.category.trim().toLowerCase();
  return (
    categories.find(
      (category) =>
        category.name_id.trim().toLowerCase() === needle ||
        category.name_en.trim().toLowerCase() === needle,
    ) ??
    categories.find(
      (category) =>
        category.name_id.toLowerCase().includes(needle) ||
        category.name_en.toLowerCase().includes(needle),
    ) ??
    null
  );
}

function validateDraft(draft: ProductDraft, skuEdited: boolean, t: Translate): string | null {
  if (draft.categoryId === '') return t('validation.required');
  if (skuEdited && draft.sku.trim() !== '') {
    if (!/^[A-Z0-9._-]{2,40}$/.test(draft.sku.trim().toUpperCase())) {
      return t('validation.skuInvalid');
    }
  }
  if (draft.nameId.trim().length < 3 || draft.nameEn.trim().length < 3) {
    return t('validation.nameMin');
  }
  if (draft.descriptionId.length > 2000 || draft.descriptionEn.length > 2000) {
    return t('validation.descriptionMax2000');
  }
  if (draft.brand.trim().length > 60) return t('validation.brandMax');
  if (draft.materialType.trim().length > 60) return t('validation.materialMax');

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

  if (draft.costPrice.trim() !== '') {
    const costPrice = Number(draft.costPrice);
    if (!Number.isInteger(costPrice) || costPrice < 0) return t('validation.priceInvalid');
  }

  const stock = Number(draft.stock);
  if (!Number.isInteger(stock) || stock < 0) return t('validation.stockInvalid');
  const minOrder = Number(draft.minOrder);
  if (!Number.isInteger(minOrder) || minOrder < 1) return t('validation.minOrderInvalid');
  const threshold = Number(draft.lowStockThreshold);
  if (draft.lowStockThreshold.trim() === '' || !Number.isInteger(threshold) || threshold < 0) {
    return t('validation.thresholdInvalid');
  }
  return null;
}

export function AdminProductCreateForm({
  categories,
  language,
  onCreated,
  onCancel,
}: {
  categories: Category[];
  language: AppLanguage;
  onCreated: (product: Product) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();

  const [draft, setDraft] = useState<ProductDraft>(() => emptyDraft(categories[0]?.id ?? ''));
  const [skuEdited, setSkuEdited] = useState(false);
  const [referenceTerm, setReferenceTerm] = useState('');
  const [pickedReferenceId, setPickedReferenceId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const referenceResults = useMemo(() => searchReferenceCatalog(referenceTerm), [referenceTerm]);
  // Preview of the SKU the server will generate while the SKU box is untouched.
  const skuPreviewValue = skuPreview(`${draft.brand} ${draft.nameEn || draft.nameId}`);

  function patch(next: Partial<ProductDraft>) {
    setDraft((current) => ({ ...current, ...next }));
  }

  function applyReference(reference: ReferenceProduct) {
    const category = findCategory(categories, reference);
    setPickedReferenceId(reference.id);
    setSkuEdited(false);
    patch({
      nameId: reference.name,
      nameEn: reference.name,
      brand: reference.brand,
      materialType: reference.materialType,
      unit: reference.unit,
      descriptionId: reference.description,
      descriptionEn: '',
      ...(category ? { categoryId: category.id } : {}),
    });
  }

  async function handleSubmit() {
    if (isSaving) return;

    const validationError = validateDraft(draft, skuEdited, t);
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSaving(true);
    setError(null);

    try {
      const typedSku = draft.sku.trim().toUpperCase();
      const created = await apiFetch<Product>('/api/admin/products', {
        method: 'POST',
        body: JSON.stringify({
          categoryId: draft.categoryId,
          ...(skuEdited && typedSku !== '' ? { sku: typedSku } : {}),
          nameId: draft.nameId.trim(),
          nameEn: draft.nameEn.trim(),
          descriptionId: draft.descriptionId.trim(),
          descriptionEn: draft.descriptionEn.trim(),
          price: Number(draft.price),
          compareAtPrice:
            draft.compareAtPrice.trim() === '' ? null : Number(draft.compareAtPrice),
          costPrice: draft.costPrice.trim() === '' ? null : Number(draft.costPrice),
          unit: draft.unit,
          priceUnit: draft.priceUnit === '' ? null : draft.priceUnit,
          stockUnit: draft.stockUnit === '' ? null : draft.stockUnit,
          stock: Number(draft.stock),
          minOrder: Number(draft.minOrder),
          lowStockThreshold: Number(draft.lowStockThreshold),
          materialType: draft.materialType.trim() === '' ? null : draft.materialType.trim(),
          brand: draft.brand.trim() === '' ? null : draft.brand.trim(),
          isActive: draft.isActive,
          isVisible: draft.isVisible,
          isFeatured: draft.isFeatured,
        }),
      });

      onCreated(created);
      toast.success(t('admin.productCreated'));
      router.refresh();
    } catch (submitError) {
      setError(resolveApiError(submitError, t));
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

      <section className="space-y-3 rounded-lg border border-dashed border-border p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-0.5">
            <h4 className="text-sm font-semibold">{t('admin.referenceTitle')}</h4>
            <p className="text-xs text-muted-foreground">{t('admin.referenceDesc')}</p>
          </div>
          <Badge variant="outline">{t('admin.referenceBadge')}</Badge>
        </div>

        <div className="relative">
          <PackageSearch
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={referenceTerm}
            onChange={(event) => setReferenceTerm(event.target.value)}
            placeholder={t('admin.referenceSearchPlaceholder')}
            aria-label={t('admin.referenceSearchPlaceholder')}
            className="pl-9"
          />
        </div>

        {referenceResults.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t('admin.referenceEmpty')}</p>
        ) : (
          <ul className="grid max-h-80 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
            {referenceResults.map((reference) => {
              const isPicked = pickedReferenceId === reference.id;
              return (
                <li key={reference.id}>
                  <button
                    type="button"
                    onClick={() => applyReference(reference)}
                    aria-pressed={isPicked}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-md border p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isPicked
                        ? 'border-foreground bg-secondary'
                        : 'border-border hover:bg-secondary',
                    )}
                  >
                    <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded">
                      <Image
                        src={reference.image}
                        alt=""
                        fill
                        sizes="56px"
                        className="object-cover"
                        unoptimized
                      />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{reference.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {reference.brand} · {reference.category}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {reference.materialType}
                      </span>
                    </span>
                    {isPicked ? (
                      <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <p className="text-xs text-muted-foreground">{t('admin.referenceHint')}</p>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground md:col-span-2">
          {t('admin.formSectionInfo')}
        </h4>
        <div>
          <Label htmlFor="new-product-name-id" required>
            {t('admin.productNameId')}
          </Label>
          <Input
            id="new-product-name-id"
            value={draft.nameId}
            onChange={(event) => patch({ nameId: event.target.value })}
            placeholder="Cat Tembok Interior 5 kg"
          />
        </div>
        <div>
          <Label htmlFor="new-product-name-en" required>
            {t('admin.productNameEn')}
          </Label>
          <Input
            id="new-product-name-en"
            value={draft.nameEn}
            onChange={(event) => patch({ nameEn: event.target.value })}
            placeholder="Interior Wall Paint 5 kg"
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
          <Select
            id="new-product-category"
            value={draft.categoryId}
            onChange={(event) => patch({ categoryId: event.target.value })}
          >
            {categories.length === 0 ? (
              <option value="">{t('admin.productCategoryEmpty')}</option>
            ) : null}
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {localized(language, category.name_id, category.name_en)}
              </option>
            ))}
          </Select>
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
        <div className="md:col-span-2">
          <Label htmlFor="new-product-desc-id">{t('admin.productDescriptionId')}</Label>
          <Textarea
            id="new-product-desc-id"
            rows={3}
            value={draft.descriptionId}
            onChange={(event) => patch({ descriptionId: event.target.value })}
            maxLength={2000}
          />
        </div>
        <div className="md:col-span-2">
          <Label htmlFor="new-product-desc-en">{t('admin.productDescriptionEn')}</Label>
          <Textarea
            id="new-product-desc-en"
            rows={3}
            value={draft.descriptionEn}
            onChange={(event) => patch({ descriptionEn: event.target.value })}
            maxLength={2000}
          />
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
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground md:col-span-2">
          {t('admin.formSectionPricing')}
        </h4>
        <div>
          <Label htmlFor="new-product-cost">{t('admin.costPrice')}</Label>
          <Input
            id="new-product-cost"
            type="number"
            min={0}
            step={1000}
            inputMode="numeric"
            placeholder="-"
            value={draft.costPrice}
            onChange={(event) => patch({ costPrice: event.target.value })}
          />
          <p className="mt-1 text-xs text-muted-foreground">{t('admin.costPriceHint')}</p>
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
          <Label htmlFor="new-product-price-unit">{t('admin.priceUnit')}</Label>
          <Select
            id="new-product-price-unit"
            value={draft.priceUnit}
            onChange={(event) => patch({ priceUnit: event.target.value as '' | ProductUnit })}
          >
            <option value="">{t('admin.unitInherit', { unit: t(`units.${draft.unit}`) })}</option>
            {PRODUCT_UNITS.map((unit) => (
              <option key={unit} value={unit}>
                {t(`units.${unit}`)}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground md:col-span-2">
          {t('admin.formSectionStock')}
        </h4>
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
          <Label htmlFor="new-product-stock-unit">{t('admin.stockUnit')}</Label>
          <Select
            id="new-product-stock-unit"
            value={draft.stockUnit}
            onChange={(event) => patch({ stockUnit: event.target.value as '' | ProductUnit })}
          >
            <option value="">{t('admin.unitInherit', { unit: t(`units.${draft.unit}`) })}</option>
            {PRODUCT_UNITS.map((unit) => (
              <option key={unit} value={unit}>
                {t(`units.${unit}`)}
              </option>
            ))}
          </Select>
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
        <div>
          <Label htmlFor="new-product-threshold" required>
            {t('admin.lowStockThreshold')}
          </Label>
          <Input
            id="new-product-threshold"
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={draft.lowStockThreshold}
            onChange={(event) => patch({ lowStockThreshold: event.target.value })}
          />
        </div>
      </div>

      <div className="space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t('admin.formSectionStatus')}
        </h4>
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
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.isVisible}
              onChange={(event) => patch({ isVisible: event.target.checked })}
              className="h-4 w-4 accent-primary"
            />
            {t('admin.productVisibleLabel')}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.isFeatured}
              onChange={(event) => patch({ isFeatured: event.target.checked })}
              className="h-4 w-4 accent-primary"
            />
            {t('admin.productFeaturedLabel')}
          </label>
        </div>
      </div>

      <FieldError message={error} />

      <Button
        type="button"
        onClick={() => void handleSubmit()}
        isLoading={isSaving}
        disabled={categories.length === 0}
      >
        <Save className="h-4 w-4" aria-hidden="true" />
        {t('admin.createProduct')}
      </Button>
    </div>
  );
}

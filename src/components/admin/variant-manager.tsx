'use client';

import { Palette, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { AdminVariantImageGrid } from '@/components/admin/variant-image-grid';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Badge, EmptyState } from '@/components/ui/feedback';
import { FieldError, Input, Label } from '@/components/ui/input';
import type { AppLanguage } from '@/i18n/config';
import { apiFetch, resolveApiError } from '@/lib/api-client';
import { localized, money } from '@/lib/localized';
import { getVariantPrice } from '@/lib/product';
import type { Product, ProductVariant, VariantImage } from '@/types';

type Translate = (key: string, options?: Record<string, unknown>) => string;

interface VariantDraft {
  nameId: string;
  nameEn: string;
  sku: string;
  colorHex: string;
  price: string;
  stock: string;
  sortOrder: string;
  isActive: boolean;
}

const DEFAULT_COLOR = '#1f2937';

function sortVariants(variants: ProductVariant[]): ProductVariant[] {
  return [...variants].sort(
    (a, b) => a.sort_order - b.sort_order || a.name_id.localeCompare(b.name_id),
  );
}

function toDraft(variant: ProductVariant): VariantDraft {
  return {
    nameId: variant.name_id,
    nameEn: variant.name_en,
    sku: variant.sku,
    colorHex: variant.color_hex ?? DEFAULT_COLOR,
    price: variant.price === null ? '' : String(variant.price),
    stock: String(variant.stock),
    sortOrder: String(variant.sort_order),
    isActive: variant.is_active,
  };
}

function emptyDraft(nextSort: number): VariantDraft {
  return {
    nameId: '',
    nameEn: '',
    sku: '',
    colorHex: DEFAULT_COLOR,
    price: '',
    stock: '0',
    sortOrder: String(nextSort),
    isActive: true,
  };
}

function validateDraft(draft: VariantDraft, t: Translate): string | null {
  if (draft.nameId.trim() === '' || draft.nameEn.trim() === '') {
    return t('validation.variantNameRequired');
  }
  // SKU is optional: blank → the server derives `<product sku>-<colour>`.
  if (
    draft.sku.trim() !== '' &&
    !/^[A-Z0-9._-]{2,40}$/.test(draft.sku.trim().toUpperCase())
  ) {
    return t('validation.skuInvalid');
  }
  if (draft.colorHex.trim() !== '' && !/^#[0-9a-fA-F]{6}$/.test(draft.colorHex.trim())) {
    return t('validation.colorInvalid');
  }
  if (draft.price.trim() !== '') {
    const price = Number(draft.price);
    if (!Number.isInteger(price) || price < 0) return t('validation.priceInvalid');
  }
  const stock = Number(draft.stock);
  if (!Number.isInteger(stock) || stock < 0) return t('validation.stockInvalid');
  const sortOrder = Number(draft.sortOrder);
  if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 999) {
    return t('validation.sortInvalid');
  }
  return null;
}

function payloadFromDraft(draft: VariantDraft) {
  const trimmedSku = draft.sku.trim().toUpperCase();
  return {
    nameId: draft.nameId.trim(),
    nameEn: draft.nameEn.trim(),
    // Omitted when blank so the server generates the SKU (create) or keeps the
    // stored SKU (edit).
    ...(trimmedSku === '' ? {} : { sku: trimmedSku }),
    colorHex: draft.colorHex.trim() === '' ? null : draft.colorHex.trim().toLowerCase(),
    price: draft.price.trim() === '' ? null : Number(draft.price),
    stock: Number(draft.stock),
    sortOrder: Number(draft.sortOrder),
    isActive: draft.isActive,
  };
}

export function AdminVariantManager({
  product,
  language,
  onVariantsChange,
}: {
  product: Product;
  language: AppLanguage;
  onVariantsChange?: (productId: string, variants: ProductVariant[]) => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [variants, setVariants] = useState<ProductVariant[]>(() =>
    sortVariants(product.product_variants ?? []),
  );
  const [draft, setDraft] = useState<VariantDraft | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    setVariants(sortVariants(product.product_variants ?? []));
  }, [product.product_variants]);

  function commit(next: ProductVariant[]) {
    const sorted = sortVariants(next);
    setVariants(sorted);
    onVariantsChange?.(product.id, sorted);
  }

  function closeForm() {
    setDraft(null);
    setEditingId(null);
    setFormError(null);
  }

  function startCreate() {
    setEditingId(null);
    setFormError(null);
    setDraft(emptyDraft(variants.length));
  }

  function startEdit(variant: ProductVariant) {
    setEditingId(variant.id);
    setFormError(null);
    setDraft(toDraft(variant));
  }

  function handleImagesChange(variantId: string, images: VariantImage[]) {
    commit(
      variants.map((variant) =>
        variant.id === variantId ? { ...variant, variant_images: images } : variant,
      ),
    );
  }

  async function handleSubmit() {
    if (!draft || isSaving) return;

    const validationError = validateDraft(draft, t);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setIsSaving(true);
    setFormError(null);

    try {
      const payload = payloadFromDraft(draft);
      const saved = editingId
        ? await apiFetch<ProductVariant>('/api/admin/products/variants', {
            method: 'PATCH',
            body: JSON.stringify({ variantId: editingId, ...payload }),
          })
        : await apiFetch<ProductVariant>('/api/admin/products/variants', {
            method: 'POST',
            body: JSON.stringify({ productId: product.id, ...payload }),
          });

      commit(
        editingId
          ? variants.map((variant) => (variant.id === saved.id ? saved : variant))
          : [...variants, saved],
      );
      setEditingId(saved.id);
      setDraft(toDraft(saved));
      toast.success(editingId ? t('admin.variantUpdated') : t('admin.variantCreated'));
      router.refresh();
    } catch (submitError) {
      setFormError(resolveApiError(submitError, t));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(variant: ProductVariant) {
    if (busyId) return;
    if (!window.confirm(t('admin.variantDeleteConfirm'))) return;

    setBusyId(variant.id);
    try {
      await apiFetch<{ variantId: string }>('/api/admin/products/variants', {
        method: 'DELETE',
        body: JSON.stringify({ variantId: variant.id }),
      });
      commit(variants.filter((item) => item.id !== variant.id));
      if (editingId === variant.id) closeForm();
      toast.success(t('admin.variantDeleted'));
      router.refresh();
    } catch (deleteError) {
      setFormError(resolveApiError(deleteError, t));
    } finally {
      setBusyId(null);
    }
  }

  const editingVariant = editingId
    ? (variants.find((variant) => variant.id === editingId) ?? null)
    : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) closeForm();
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-label={t('admin.manageVariants')}
          title={t('admin.manageVariants')}
        >
          <Palette className="h-4 w-4" aria-hidden="true" />
        </Button>
      </DialogTrigger>

      <DialogContent className="max-w-3xl">
        <div className="space-y-1 pr-8">
          <DialogTitle>{t('admin.variantsTitle')}</DialogTitle>
          <DialogDescription>{t('admin.variantsDesc')}</DialogDescription>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Badge variant="outline">{t('admin.variantCount', { count: variants.length })}</Badge>
          <Button
            type="button"
            size="sm"
            onClick={startCreate}
            disabled={isSaving || draft !== null}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('admin.addVariant')}
          </Button>
        </div>

        {variants.length === 0 ? (
          <EmptyState
            className="mt-4 py-10"
            icon={<Palette className="h-8 w-8" aria-hidden="true" />}
            title={t('admin.variantEmpty')}
            description={t('admin.variantEmptyDesc')}
          />
        ) : (
          <ul className="mt-4 space-y-2">
            {variants.map((variant) => (
              <li
                key={variant.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="h-8 w-8 shrink-0 rounded-full border border-border"
                    style={{ backgroundColor: variant.color_hex ?? undefined }}
                  />
                  <div className="min-w-0 space-y-0.5">
                    <p className="flex flex-wrap items-center gap-2 truncate text-sm font-medium">
                      {localized(language, variant.name_id, variant.name_en)}
                      {variant.is_active ? null : <Badge variant="secondary">{t('admin.inactive')}</Badge>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {variant.sku} · {money(language, getVariantPrice(product, variant))} ·{' '}
                      {t('admin.stock')} {variant.stock}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="px-2"
                    onClick={() => startEdit(variant)}
                    disabled={isSaving}
                    aria-label={t('admin.variantEdit')}
                    title={t('admin.variantEdit')}
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="px-2 text-destructive hover:text-destructive"
                    onClick={() => void handleDelete(variant)}
                    disabled={busyId === variant.id}
                    aria-label={t('admin.variantDelete')}
                    title={t('admin.variantDelete')}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {draft ? (
          <div className="mt-4 space-y-4 rounded-lg border border-primary/40 bg-secondary/20 p-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold">
                {editingVariant ? t('admin.editVariant') : t('admin.newVariant')}
              </h3>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={closeForm}
                disabled={isSaving}
              >
                <X className="h-4 w-4" aria-hidden="true" />
                {t('admin.cancelEdit')}
              </Button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor={`variant-name-id-${product.id}`} required>
                  {t('admin.variantNameId')}
                </Label>
                <Input
                  id={`variant-name-id-${product.id}`}
                  value={draft.nameId}
                  onChange={(event) => setDraft({ ...draft, nameId: event.target.value })}
                  placeholder="Merah Batu"
                />
              </div>
              <div>
                <Label htmlFor={`variant-name-en-${product.id}`} required>
                  {t('admin.variantNameEn')}
                </Label>
                <Input
                  id={`variant-name-en-${product.id}`}
                  value={draft.nameEn}
                  onChange={(event) => setDraft({ ...draft, nameEn: event.target.value })}
                  placeholder="Brick Red"
                />
              </div>
              <div>
                <Label htmlFor={`variant-sku-${product.id}`}>{t('admin.variantSku')}</Label>
                <Input
                  id={`variant-sku-${product.id}`}
                  value={draft.sku}
                  onChange={(event) => setDraft({ ...draft, sku: event.target.value })}
                  placeholder={`${product.sku}-MERAH`}
                  className="uppercase"
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  {t('admin.variantSkuHint')}
                </p>
              </div>
              <div>
                <Label htmlFor={`variant-color-${product.id}`}>{t('admin.variantColor')}</Label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={draft.colorHex === '' ? DEFAULT_COLOR : draft.colorHex}
                    onChange={(event) => setDraft({ ...draft, colorHex: event.target.value })}
                    aria-label={t('admin.variantColor')}
                    className="h-10 w-12 cursor-pointer rounded-md border border-input bg-background p-1"
                  />
                  <Input
                    id={`variant-color-${product.id}`}
                    value={draft.colorHex}
                    onChange={(event) => setDraft({ ...draft, colorHex: event.target.value })}
                    placeholder={DEFAULT_COLOR}
                    maxLength={7}
                    className="flex-1 font-mono"
                  />
                </div>
              </div>
              <div>
                <Label htmlFor={`variant-price-${product.id}`}>{t('admin.variantPrice')}</Label>
                <Input
                  id={`variant-price-${product.id}`}
                  type="number"
                  min={0}
                  step={1000}
                  inputMode="numeric"
                  value={draft.price}
                  onChange={(event) => setDraft({ ...draft, price: event.target.value })}
                  placeholder={t('admin.variantPricePlaceholder')}
                />
                <p className="mt-1 text-xs text-muted-foreground">{t('admin.variantPriceHint')}</p>
              </div>
              <div>
                <Label htmlFor={`variant-stock-${product.id}`} required>
                  {t('admin.variantStock')}
                </Label>
                <Input
                  id={`variant-stock-${product.id}`}
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  value={draft.stock}
                  onChange={(event) => setDraft({ ...draft, stock: event.target.value })}
                />
              </div>
              <div>
                <Label htmlFor={`variant-sort-${product.id}`}>{t('admin.variantSort')}</Label>
                <Input
                  id={`variant-sort-${product.id}`}
                  type="number"
                  min={0}
                  max={999}
                  step={1}
                  inputMode="numeric"
                  value={draft.sortOrder}
                  onChange={(event) => setDraft({ ...draft, sortOrder: event.target.value })}
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={draft.isActive}
                onChange={(event) => setDraft({ ...draft, isActive: event.target.checked })}
                className="h-4 w-4 accent-primary"
              />
              {t('admin.variantActiveLabel')}
            </label>

            <FieldError message={formError} />

            <Button type="button" onClick={() => void handleSubmit()} isLoading={isSaving}>
              <Save className="h-4 w-4" aria-hidden="true" />
              {t('common.save')}
            </Button>

            {editingVariant ? (
              <AdminVariantImageGrid
                variantId={editingVariant.id}
                images={editingVariant.variant_images ?? []}
                onImagesChange={(images) => handleImagesChange(editingVariant.id, images)}
              />
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

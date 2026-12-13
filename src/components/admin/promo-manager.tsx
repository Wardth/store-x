'use client';

import { Plus, TicketPercent } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Badge, EmptyState } from '@/components/ui/feedback';
import { FieldError, Input, Label, Select, Textarea } from '@/components/ui/input';
import type { AppLanguage } from '@/i18n/config';
import { apiFetch, resolveApiError } from '@/lib/api-client';
import { localized, money } from '@/lib/localized';
import { formatDate, formatNumber } from '@/lib/utils';
import type { DiscountType, PromoCode } from '@/types';

type Translate = (key: string, options?: Record<string, unknown>) => string;

interface PromoFormState {
  code: string;
  description: string;
  discountType: DiscountType;
  discountValue: string;
  minTransaction: string;
  maxDiscount: string;
  startsAt: string;
  endsAt: string;
  usageLimit: string;
  perUserLimit: string;
  isActive: boolean;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** ISO timestamp → `<input type="date">` value in the visitor's timezone. */
function toDateInputValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Date input value → ISO timestamp; the end date covers the whole day. */
function dateInputToIso(value: string, endOfDay = false): string {
  return new Date(`${value}T${endOfDay ? '23:59:59' : '00:00:00'}`).toISOString();
}

function addDays(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toDateInputValue(date.toISOString());
}

function emptyForm(): PromoFormState {
  return {
    code: '',
    description: '',
    discountType: 'percentage',
    discountValue: '10',
    minTransaction: '0',
    maxDiscount: '',
    startsAt: toDateInputValue(new Date().toISOString()),
    endsAt: addDays(30),
    usageLimit: '',
    perUserLimit: '1',
    isActive: true,
  };
}

function formFromPromo(promo: PromoCode): PromoFormState {
  return {
    code: promo.code,
    description: promo.description_id ?? promo.description_en ?? '',
    discountType: promo.discount_type,
    discountValue: String(promo.discount_value),
    minTransaction: String(promo.min_transaction),
    maxDiscount: promo.max_discount === null ? '' : String(promo.max_discount),
    startsAt: toDateInputValue(promo.starts_at),
    endsAt: toDateInputValue(promo.ends_at),
    usageLimit: promo.usage_limit === null ? '' : String(promo.usage_limit),
    perUserLimit: String(promo.per_user_limit),
    isActive: promo.is_active,
  };
}

function optionalInt(value: string): number | null {
  if (value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : Number.NaN;
}

function validateForm(form: PromoFormState, t: Translate): string | null {
  const code = form.code.trim();
  if (code.length < 3 || !/^[A-Za-z0-9_-]+$/.test(code)) return t('validation.promoCodeInvalid');

  const discountValue = Number(form.discountValue);
  if (!Number.isInteger(discountValue) || discountValue < 1) {
    return t('validation.promoValueInvalid');
  }
  if (form.discountType === 'percentage' && discountValue > 100) {
    return t('admin.percentageMax');
  }

  const minTransaction = form.minTransaction.trim() === '' ? 0 : Number(form.minTransaction);
  if (!Number.isInteger(minTransaction) || minTransaction < 0) {
    return t('validation.amountInvalid');
  }

  const maxDiscount = optionalInt(form.maxDiscount);
  if (maxDiscount !== null && (Number.isNaN(maxDiscount) || maxDiscount < 1)) {
    return t('validation.amountInvalid');
  }

  if (!form.startsAt || !form.endsAt) return t('validation.dateInvalid');
  const startsAt = new Date(dateInputToIso(form.startsAt)).getTime();
  const endsAt = new Date(dateInputToIso(form.endsAt, true)).getTime();
  if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt) {
    return t('admin.dateRangeInvalid');
  }

  const usageLimit = optionalInt(form.usageLimit);
  if (usageLimit !== null && (Number.isNaN(usageLimit) || usageLimit < 1)) {
    return t('validation.limitInvalid');
  }

  const perUserLimit = Number(form.perUserLimit);
  if (!Number.isInteger(perUserLimit) || perUserLimit < 1) return t('validation.limitInvalid');

  return null;
}

export function AdminPromoManager({
  initialPromos,
  language,
}: {
  initialPromos: PromoCode[];
  language: AppLanguage;
}) {
  const { t } = useTranslation();
  const router = useRouter();

  const [promos, setPromos] = useState(initialPromos);
  const [form, setForm] = useState<PromoFormState>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  function updateForm(patch: Partial<PromoFormState>) {
    setForm((current) => ({ ...current, ...patch }));
  }

  function startCreate() {
    setEditingId(null);
    setForm(emptyForm());
    setFormError(null);
  }

  function startEdit(promo: PromoCode) {
    setEditingId(promo.id);
    setForm(formFromPromo(promo));
    setFormError(null);
    if (typeof document !== 'undefined') {
      document.getElementById('promo-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving) return;

    const error = validateForm(form, t);
    if (error) {
      setFormError(error);
      return;
    }

    setIsSaving(true);
    setFormError(null);

    const maxDiscount = optionalInt(form.maxDiscount);
    const usageLimit = optionalInt(form.usageLimit);
    const payload = {
      code: form.code.trim().toUpperCase(),
      description: form.description.trim(),
      discountType: form.discountType,
      discountValue: Number(form.discountValue),
      minTransaction: Number(form.minTransaction) || 0,
      maxDiscount,
      startsAt: dateInputToIso(form.startsAt),
      endsAt: dateInputToIso(form.endsAt, true),
      usageLimit,
      perUserLimit: Number(form.perUserLimit),
      isActive: form.isActive,
    };

    try {
      if (editingId) {
        const saved = await apiFetch<PromoCode>('/api/admin/promos', {
          method: 'PATCH',
          body: JSON.stringify({ ...payload, promoId: editingId }),
        });
        setPromos((current) => current.map((promo) => (promo.id === saved.id ? saved : promo)));
        toast.success(t('admin.promoUpdated'));
      } else {
        const created = await apiFetch<PromoCode>('/api/admin/promos', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setPromos((current) => [created, ...current]);
        toast.success(t('admin.promoCreated'));
      }

      setEditingId(null);
      setForm(emptyForm());
      router.refresh();
    } catch (saveError) {
      setFormError(resolveApiError(saveError, t));
    } finally {
      setIsSaving(false);
    }
  }

  async function togglePromo(promo: PromoCode) {
    if (busyId) return;

    setBusyId(promo.id);
    try {
      const saved = await apiFetch<PromoCode>('/api/admin/promos', {
        method: 'PATCH',
        body: JSON.stringify({ promoId: promo.id, isActive: !promo.is_active }),
      });
      setPromos((current) => current.map((item) => (item.id === saved.id ? saved : item)));
      if (editingId === saved.id) {
        setForm((current) => ({ ...current, isActive: saved.is_active }));
      }
      toast.success(t('admin.promoStatusUpdated'));
      router.refresh();
    } catch (toggleError) {
      toast.error(resolveApiError(toggleError, t));
    } finally {
      setBusyId(null);
    }
  }

  function describeDiscount(promo: PromoCode): string {
    return promo.discount_type === 'percentage'
      ? t('promo.discountPercentage', { value: promo.discount_value })
      : t('promo.discountFixed', { amount: money(language, promo.discount_value) });
  }

  function scopeLabel(promo: PromoCode): string {
    if (promo.scope === 'product') return t('promo.scopeProduct');
    if (promo.scope === 'category') return t('promo.scopeCategory');
    return t('promo.scopeAll');
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <section className="order-2 space-y-4 lg:order-1">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">{t('admin.promoList')}</h2>
            <p className="text-sm text-muted-foreground">{t('admin.promosDesc')}</p>
          </div>
          <Badge variant="outline">
            {t('admin.promoCount', { count: promos.length })}
          </Badge>
        </div>

        {promos.length === 0 ? (
          <EmptyState
            icon={<TicketPercent className="h-8 w-8" aria-hidden="true" />}
            title={t('admin.promoEmpty')}
            description={t('admin.promoEmptyDesc')}
            action={<Button onClick={startCreate}>{t('admin.createPromo')}</Button>}
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {promos.map((promo) => {
              const description = localized(
                language,
                promo.description_id,
                promo.description_en,
              );
              const isEditing = editingId === promo.id;

              return (
                <article
                  key={promo.id}
                  className={`surface-card space-y-3 p-4 ${isEditing ? 'ring-2 ring-primary/40' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-sm font-semibold">{promo.code}</p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {description || scopeLabel(promo)}
                      </p>
                    </div>
                    <Badge variant={promo.is_active ? 'success' : 'secondary'}>
                      {promo.is_active ? t('admin.promoActive') : t('admin.promoInactive')}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="accent">{describeDiscount(promo)}</Badge>
                    <Badge variant="outline">{scopeLabel(promo)}</Badge>
                  </div>

                  <dl className="space-y-1 text-xs text-muted-foreground">
                    <div className="flex items-center justify-between gap-2">
                      <dt>{t('admin.minTransaction')}</dt>
                      <dd>{money(language, promo.min_transaction)}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt>{t('admin.period')}</dt>
                      <dd className="text-right">
                        {formatDate(promo.starts_at, language)} –{' '}
                        {formatDate(promo.ends_at, language)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt>{t('admin.usageLimit')}</dt>
                      <dd>
                        {promo.usage_limit === null
                          ? t('admin.usedUnlimited', {
                              used: formatNumber(promo.used_count ?? 0, language),
                            })
                          : t('admin.usedOfLimit', {
                              used: formatNumber(promo.used_count ?? 0, language),
                              limit: formatNumber(promo.usage_limit, language),
                            })}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt>{t('admin.perUserLimit')}</dt>
                      <dd>{formatNumber(promo.per_user_limit, language)}</dd>
                    </div>
                  </dl>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => startEdit(promo)}
                    >
                      {t('common.edit')}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={promo.is_active ? 'destructive' : 'success'}
                      onClick={() => void togglePromo(promo)}
                      isLoading={busyId === promo.id}
                      disabled={Boolean(busyId) && busyId !== promo.id}
                    >
                      {promo.is_active ? t('admin.deactivate') : t('admin.activate')}
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section
        id="promo-form"
        className="surface-card order-1 h-fit scroll-mt-24 space-y-4 p-5 lg:order-2 lg:sticky lg:top-24"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">
              {editingId ? t('admin.editPromo') : t('admin.createPromo')}
            </h2>
            <p className="text-xs text-muted-foreground">{t('admin.promoFormHint')}</p>
          </div>
          <TicketPercent className="h-5 w-5 text-primary" aria-hidden="true" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-3" noValidate>
          <div>
            <Label htmlFor="promo-code" required>
              {t('admin.promoCode')}
            </Label>
            <Input
              id="promo-code"
              value={form.code}
              onChange={(event) => updateForm({ code: event.target.value })}
              placeholder={t('admin.promoCodePlaceholder')}
              maxLength={32}
              autoComplete="off"
              className="font-mono uppercase"
              aria-invalid={Boolean(formError)}
            />
          </div>

          <div>
            <Label htmlFor="promo-description">{t('admin.promoDescription')}</Label>
            <Textarea
              id="promo-description"
              rows={2}
              value={form.description}
              onChange={(event) => updateForm({ description: event.target.value })}
              placeholder={t('admin.promoDescriptionPlaceholder')}
              maxLength={200}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="promo-type">{t('admin.discountType')}</Label>
              <Select
                id="promo-type"
                value={form.discountType}
                onChange={(event) =>
                  updateForm({ discountType: event.target.value as DiscountType })
                }
              >
                <option value="percentage">{t('admin.discountPercentage')}</option>
                <option value="fixed">{t('admin.discountFixed')}</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="promo-value" required>
                {t('admin.discountValue')}
              </Label>
              <Input
                id="promo-value"
                type="number"
                min={1}
                step={1}
                inputMode="numeric"
                value={form.discountValue}
                onChange={(event) => updateForm({ discountValue: event.target.value })}
                aria-invalid={Boolean(formError)}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="promo-min">{t('admin.minTransaction')}</Label>
              <Input
                id="promo-min"
                type="number"
                min={0}
                step={1000}
                inputMode="numeric"
                value={form.minTransaction}
                onChange={(event) => updateForm({ minTransaction: event.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="promo-max">{t('admin.maxDiscount')}</Label>
              <Input
                id="promo-max"
                type="number"
                min={1}
                step={1000}
                inputMode="numeric"
                value={form.maxDiscount}
                onChange={(event) => updateForm({ maxDiscount: event.target.value })}
                placeholder={t('admin.unlimited')}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="promo-start" required>
                {t('admin.startsAt')}
              </Label>
              <Input
                id="promo-start"
                type="date"
                value={form.startsAt}
                onChange={(event) => updateForm({ startsAt: event.target.value })}
                aria-invalid={Boolean(formError)}
              />
            </div>
            <div>
              <Label htmlFor="promo-end" required>
                {t('admin.endsAt')}
              </Label>
              <Input
                id="promo-end"
                type="date"
                min={form.startsAt}
                value={form.endsAt}
                onChange={(event) => updateForm({ endsAt: event.target.value })}
                aria-invalid={Boolean(formError)}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="promo-usage">{t('admin.usageLimit')}</Label>
              <Input
                id="promo-usage"
                type="number"
                min={1}
                step={1}
                inputMode="numeric"
                value={form.usageLimit}
                onChange={(event) => updateForm({ usageLimit: event.target.value })}
                placeholder={t('admin.unlimited')}
              />
            </div>
            <div>
              <Label htmlFor="promo-per-user">{t('admin.perUserLimit')}</Label>
              <Input
                id="promo-per-user"
                type="number"
                min={1}
                step={1}
                inputMode="numeric"
                value={form.perUserLimit}
                onChange={(event) => updateForm({ perUserLimit: event.target.value })}
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(event) => updateForm({ isActive: event.target.checked })}
              className="h-4 w-4 rounded border-input accent-primary"
            />
            {t('admin.promoActive')}
          </label>

          <FieldError message={formError} />

          <div className="flex flex-wrap gap-2 pt-1">
            <Button type="submit" isLoading={isSaving} disabled={isSaving}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {editingId ? t('admin.updatePromo') : t('admin.submitPromo')}
            </Button>
            {editingId ? (
              <Button type="button" variant="outline" onClick={startCreate} disabled={isSaving}>
                {t('admin.cancelEdit')}
              </Button>
            ) : null}
          </div>
        </form>
      </section>
    </div>
  );
}

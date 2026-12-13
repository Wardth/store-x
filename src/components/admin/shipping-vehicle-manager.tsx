'use client';

import { Plus, RotateCcw, Save, Truck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Badge, EmptyState } from '@/components/ui/feedback';
import { FieldError, Input, Label } from '@/components/ui/input';
import type { AppLanguage } from '@/i18n/config';
import { apiFetch, resolveApiError } from '@/lib/api-client';
import { money } from '@/lib/localized';
import type { ShippingVehicle } from '@/types';

type Translate = (key: string, options?: Record<string, unknown>) => string;

interface Draft {
  nameId: string;
  nameEn: string;
  descriptionId: string;
  descriptionEn: string;
  fee: string;
  sortOrder: string;
  isActive: boolean;
}

const EMPTY_DRAFT: Draft = {
  nameId: '',
  nameEn: '',
  descriptionId: '',
  descriptionEn: '',
  fee: '50000',
  sortOrder: '0',
  isActive: true,
};

function toDraft(vehicle: ShippingVehicle): Draft {
  return {
    nameId: vehicle.name_id,
    nameEn: vehicle.name_en,
    descriptionId: vehicle.description_id ?? '',
    descriptionEn: vehicle.description_en ?? '',
    fee: String(vehicle.fee),
    sortOrder: String(vehicle.sort_order),
    isActive: vehicle.is_active,
  };
}

function validateDraft(draft: Draft, t: Translate): string | null {
  if (!draft.nameId.trim() || !draft.nameEn.trim()) return t('validation.required');
  if (draft.nameId.trim().length > 60 || draft.nameEn.trim().length > 60) {
    return t('validation.descriptionMax');
  }
  if (draft.descriptionId.trim().length > 160 || draft.descriptionEn.trim().length > 160) {
    return t('validation.descriptionMax');
  }

  const fee = Number(draft.fee);
  if (!Number.isInteger(fee) || fee < 0) return t('validation.amountInvalid');

  const sortOrder = Number(draft.sortOrder);
  if (!Number.isInteger(sortOrder) || sortOrder < 0) return t('validation.amountInvalid');

  return null;
}

function payloadFromDraft(draft: Draft) {
  return {
    nameId: draft.nameId.trim(),
    nameEn: draft.nameEn.trim(),
    descriptionId: draft.descriptionId.trim() || null,
    descriptionEn: draft.descriptionEn.trim() || null,
    fee: Number(draft.fee),
    sortOrder: Number(draft.sortOrder),
    isActive: draft.isActive,
  };
}

export function AdminShippingVehicleManager({
  initialVehicles,
  language,
}: {
  initialVehicles: ShippingVehicle[];
  language: AppLanguage;
}) {
  const { t } = useTranslation();
  const router = useRouter();

  const [vehicles, setVehicles] = useState(initialVehicles);
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(initialVehicles.map((vehicle) => [vehicle.id, toDraft(vehicle)])),
  );
  const [newDraft, setNewDraft] = useState<Draft | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [createError, setCreateError] = useState<string | null>(null);

  function updateDraft(vehicleId: string, patch: Partial<Draft>) {
    setDrafts((current) => ({
      ...current,
      [vehicleId]: { ...current[vehicleId], ...patch },
    }));
  }

  function resetDraft(vehicle: ShippingVehicle) {
    setDrafts((current) => ({ ...current, [vehicle.id]: toDraft(vehicle) }));
    setErrors((current) => ({ ...current, [vehicle.id]: null }));
  }

  async function saveVehicle(vehicle: ShippingVehicle) {
    if (savingId) return;
    const draft = drafts[vehicle.id] ?? toDraft(vehicle);
    const error = validateDraft(draft, t);
    if (error) {
      setErrors((current) => ({ ...current, [vehicle.id]: error }));
      return;
    }

    setSavingId(vehicle.id);
    setErrors((current) => ({ ...current, [vehicle.id]: null }));

    try {
      const saved = await apiFetch<ShippingVehicle>('/api/admin/shipping', {
        method: 'PATCH',
        body: JSON.stringify({ vehicleId: vehicle.id, ...payloadFromDraft(draft) }),
      });
      setVehicles((current) =>
        current.map((item) => (item.id === saved.id ? saved : item)),
      );
      setDrafts((current) => ({ ...current, [saved.id]: toDraft(saved) }));
      toast.success(t('admin.shippingSaved'));
      router.refresh();
    } catch (saveError) {
      setErrors((current) => ({
        ...current,
        [vehicle.id]: resolveApiError(saveError, t),
      }));
    } finally {
      setSavingId(null);
    }
  }

  async function createVehicle() {
    if (!newDraft || savingId) return;
    const error = validateDraft(newDraft, t);
    if (error) {
      setCreateError(error);
      return;
    }

    setSavingId('new');
    setCreateError(null);

    try {
      const created = await apiFetch<ShippingVehicle>('/api/admin/shipping', {
        method: 'POST',
        body: JSON.stringify(payloadFromDraft(newDraft)),
      });
      setVehicles((current) =>
        [...current, created].sort(
          (a, b) => a.sort_order - b.sort_order || a.name_id.localeCompare(b.name_id),
        ),
      );
      setDrafts((current) => ({ ...current, [created.id]: toDraft(created) }));
      setNewDraft(null);
      toast.success(t('admin.shippingCreated'));
      router.refresh();
    } catch (createFailure) {
      setCreateError(resolveApiError(createFailure, t));
    } finally {
      setSavingId(null);
    }
  }


  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Truck className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('admin.shippingTitle')}
          </h2>
          <p className="text-sm text-muted-foreground">{t('admin.shippingDesc')}</p>
        </div>
        <Button type="button" onClick={() => setNewDraft({ ...EMPTY_DRAFT })}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('admin.addShipping')}
        </Button>
      </div>

      {newDraft ? (
        <div className="surface-card space-y-4 border-primary/40 p-5">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold">{t('admin.newShipping')}</h3>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setNewDraft(null);
                setCreateError(null);
              }}
            >
              {t('admin.cancelEdit')}
            </Button>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <Label htmlFor="new-shipping-name-id" required>
                {t('admin.shippingNameId')}
              </Label>
              <Input
                id="new-shipping-name-id"
                value={newDraft.nameId}
                onChange={(event) =>
                  setNewDraft({ ...newDraft, nameId: event.target.value })
                }
                placeholder="Mobil Kecil"
              />
            </div>
            <div>
              <Label htmlFor="new-shipping-name-en" required>
                {t('admin.shippingNameEn')}
              </Label>
              <Input
                id="new-shipping-name-en"
                value={newDraft.nameEn}
                onChange={(event) =>
                  setNewDraft({ ...newDraft, nameEn: event.target.value })
                }
                placeholder="Small Car"
              />
            </div>
            <div>
              <Label htmlFor="new-shipping-desc-id">{t('admin.shippingDescriptionId')}</Label>
              <Input
                id="new-shipping-desc-id"
                value={newDraft.descriptionId}
                onChange={(event) =>
                  setNewDraft({ ...newDraft, descriptionId: event.target.value })
                }
              />
            </div>
            <div>
              <Label htmlFor="new-shipping-desc-en">{t('admin.shippingDescriptionEn')}</Label>
              <Input
                id="new-shipping-desc-en"
                value={newDraft.descriptionEn}
                onChange={(event) =>
                  setNewDraft({ ...newDraft, descriptionEn: event.target.value })
                }
              />
            </div>
            <div>
              <Label htmlFor="new-shipping-fee" required>
                {t('admin.shippingFee')}
              </Label>
              <Input
                id="new-shipping-fee"
                type="number"
                min={0}
                step={1000}
                inputMode="numeric"
                value={newDraft.fee}
                onChange={(event) => setNewDraft({ ...newDraft, fee: event.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="new-shipping-sort">{t('admin.shippingSort')}</Label>
              <Input
                id="new-shipping-sort"
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                value={newDraft.sortOrder}
                onChange={(event) =>
                  setNewDraft({ ...newDraft, sortOrder: event.target.value })
                }
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={newDraft.isActive}
              onChange={(event) =>
                setNewDraft({ ...newDraft, isActive: event.target.checked })
              }
              className="h-4 w-4 accent-primary"
            />
            {t('admin.shippingActive')}
          </label>
          <FieldError message={createError} />
          <Button
            type="button"
            onClick={() => void createVehicle()}
            isLoading={savingId === 'new'}
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {t('admin.createShipping')}
          </Button>
        </div>
      ) : null}


      {vehicles.length === 0 ? (
        <EmptyState
          title={t('admin.shippingEmpty')}
          description={t('admin.shippingEmptyDesc')}
          action={
            <Button type="button" onClick={() => setNewDraft({ ...EMPTY_DRAFT })}>
              {t('admin.addShipping')}
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {vehicles.map((vehicle) => {
            const draft = drafts[vehicle.id] ?? toDraft(vehicle);
            const error = errors[vehicle.id] ?? null;

            return (
              <div key={vehicle.id} className="surface-card space-y-4 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="flex items-center gap-2 font-semibold">
                      <Truck className="h-4 w-4 text-primary" aria-hidden="true" />
                      {vehicle.name_id} / {vehicle.name_en}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {money(language, vehicle.fee)} · {t('admin.shippingSort')}{' '}
                      {vehicle.sort_order}
                    </p>
                  </div>
                  <Badge variant={vehicle.is_active ? 'success' : 'secondary'}>
                    {vehicle.is_active ? t('admin.shippingActive') : t('admin.shippingInactive')}
                  </Badge>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <Label htmlFor={`shipping-name-id-${vehicle.id}`}>
                      {t('admin.shippingNameId')}
                    </Label>
                    <Input
                      id={`shipping-name-id-${vehicle.id}`}
                      value={draft.nameId}
                      onChange={(event) =>
                        updateDraft(vehicle.id, { nameId: event.target.value })
                      }
                    />
                  </div>
                  <div>
                    <Label htmlFor={`shipping-name-en-${vehicle.id}`}>
                      {t('admin.shippingNameEn')}
                    </Label>
                    <Input
                      id={`shipping-name-en-${vehicle.id}`}
                      value={draft.nameEn}
                      onChange={(event) =>
                        updateDraft(vehicle.id, { nameEn: event.target.value })
                      }
                    />
                  </div>
                  <div>
                    <Label htmlFor={`shipping-desc-id-${vehicle.id}`}>
                      {t('admin.shippingDescriptionId')}
                    </Label>
                    <Input
                      id={`shipping-desc-id-${vehicle.id}`}
                      value={draft.descriptionId}
                      onChange={(event) =>
                        updateDraft(vehicle.id, { descriptionId: event.target.value })
                      }
                    />
                  </div>
                  <div>
                    <Label htmlFor={`shipping-desc-en-${vehicle.id}`}>
                      {t('admin.shippingDescriptionEn')}
                    </Label>
                    <Input
                      id={`shipping-desc-en-${vehicle.id}`}
                      value={draft.descriptionEn}
                      onChange={(event) =>
                        updateDraft(vehicle.id, { descriptionEn: event.target.value })
                      }
                    />
                  </div>
                  <div>
                    <Label htmlFor={`shipping-fee-${vehicle.id}`}>
                      {t('admin.shippingFee')}
                    </Label>
                    <Input
                      id={`shipping-fee-${vehicle.id}`}
                      type="number"
                      min={0}
                      step={1000}
                      inputMode="numeric"
                      value={draft.fee}
                      onChange={(event) =>
                        updateDraft(vehicle.id, { fee: event.target.value })
                      }
                    />
                  </div>
                  <div>
                    <Label htmlFor={`shipping-sort-${vehicle.id}`}>
                      {t('admin.shippingSort')}
                    </Label>
                    <Input
                      id={`shipping-sort-${vehicle.id}`}
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={draft.sortOrder}
                      onChange={(event) =>
                        updateDraft(vehicle.id, { sortOrder: event.target.value })
                      }
                    />
                  </div>
                </div>


                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={draft.isActive}
                      onChange={(event) =>
                        updateDraft(vehicle.id, { isActive: event.target.checked })
                      }
                      className="h-4 w-4 accent-primary"
                    />
                    {t('admin.shippingActive')}
                  </label>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => resetDraft(vehicle)}
                      disabled={savingId === vehicle.id}
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      {t('admin.resetRow')}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => void saveVehicle(vehicle)}
                      isLoading={savingId === vehicle.id}
                    >
                      <Save className="h-4 w-4" aria-hidden="true" />
                      {t('common.save')}
                    </Button>
                  </div>
                </div>
                <FieldError message={error} />
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}


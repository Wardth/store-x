'use client';

import { Clock, Plus, Power, Save, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/feedback';
import { FieldError, Input, Label } from '@/components/ui/input';
import { DELIVERY_TIME_PATTERN } from '@/lib/delivery';
import { apiFetch, resolveApiError } from '@/lib/api-client';
import type { DeliverySettings, DeliveryTimeSlot } from '@/types';

interface SlotDraft {
  time: string;
  isActive: boolean;
}

function toDraft(slot: DeliveryTimeSlot): SlotDraft {
  return { time: slot.time_of_day, isActive: slot.is_active };
}

function sortSlots(slots: DeliveryTimeSlot[]): DeliveryTimeSlot[] {
  return [...slots].sort(
    (a, b) => a.sort_order - b.sort_order || a.time_of_day.localeCompare(b.time_of_day),
  );
}

/**
 * Owner controls for the global delivery switch and the daily delivery hours.
 * Buyers only see active hours that have not passed yet (store timezone).
 */
export function AdminDeliveryManager({
  initialEnabled,
  initialSlots,
}: {
  initialEnabled: boolean;
  initialSlots: DeliveryTimeSlot[];
}) {
  const { t } = useTranslation();
  const router = useRouter();

  const [enabled, setEnabled] = useState(initialEnabled);
  const [savingToggle, setSavingToggle] = useState(false);
  const [toggleError, setToggleError] = useState<string | null>(null);

  const [slots, setSlots] = useState(() => sortSlots(initialSlots));
  const [drafts, setDrafts] = useState<Record<string, SlotDraft>>(() =>
    Object.fromEntries(initialSlots.map((slot) => [slot.id, toDraft(slot)])),
  );
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [newTime, setNewTime] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  async function toggleDelivery(next: boolean) {
    if (savingToggle) return;
    setSavingToggle(true);
    setToggleError(null);

    try {
      const saved = await apiFetch<DeliverySettings>('/api/admin/delivery', {
        method: 'PATCH',
        body: JSON.stringify({ isEnabled: next }),
      });
      setEnabled(saved.is_enabled);
      toast.success(t('admin.deliverySettingsSaved'));
      router.refresh();
    } catch (error) {
      setToggleError(resolveApiError(error, t));
    } finally {
      setSavingToggle(false);
    }
  }

  function updateDraft(slotId: string, patch: Partial<SlotDraft>) {
    setDrafts((current) => ({
      ...current,
      [slotId]: { ...current[slotId], ...patch },
    }));
  }

  async function saveSlot(slot: DeliveryTimeSlot) {
    if (savingId || deletingId) return;
    const draft = drafts[slot.id] ?? toDraft(slot);

    if (!DELIVERY_TIME_PATTERN.test(draft.time)) {
      setErrors((current) => ({ ...current, [slot.id]: t('validation.timeInvalid') }));
      return;
    }

    setSavingId(slot.id);
    setErrors((current) => ({ ...current, [slot.id]: null }));

    try {
      const saved = await apiFetch<DeliveryTimeSlot>('/api/admin/delivery', {
        method: 'PUT',
        body: JSON.stringify({
          slotId: slot.id,
          time: draft.time,
          isActive: draft.isActive,
        }),
      });
      setSlots((current) => sortSlots(current.map((item) => (item.id === saved.id ? saved : item))));
      setDrafts((current) => ({ ...current, [saved.id]: toDraft(saved) }));
      toast.success(t('admin.deliverySlotUpdated'));
      router.refresh();
    } catch (error) {
      setErrors((current) => ({ ...current, [slot.id]: resolveApiError(error, t) }));
    } finally {
      setSavingId(null);
    }
  }

  async function deleteSlot(slot: DeliveryTimeSlot) {
    if (savingId || deletingId) return;
    if (!window.confirm(t('admin.deliverySlotDeleteConfirm', { time: slot.time_of_day }))) return;

    setDeletingId(slot.id);
    setErrors((current) => ({ ...current, [slot.id]: null }));

    try {
      await apiFetch<{ slotId: string }>('/api/admin/delivery', {
        method: 'DELETE',
        body: JSON.stringify({ slotId: slot.id }),
      });
      setSlots((current) => current.filter((item) => item.id !== slot.id));
      toast.success(t('admin.deliverySlotDeleted'));
      router.refresh();
    } catch (error) {
      setErrors((current) => ({ ...current, [slot.id]: resolveApiError(error, t) }));
    } finally {
      setDeletingId(null);
    }
  }

  async function createSlot() {
    if (creating || savingId) return;

    if (!DELIVERY_TIME_PATTERN.test(newTime)) {
      setCreateError(t('validation.timeInvalid'));
      return;
    }

    setCreating(true);
    setCreateError(null);

    try {
      const created = await apiFetch<DeliveryTimeSlot>('/api/admin/delivery', {
        method: 'POST',
        body: JSON.stringify({ time: newTime }),
      });
      setSlots((current) => sortSlots([...current, created]));
      setDrafts((current) => ({ ...current, [created.id]: toDraft(created) }));
      setNewTime('');
      toast.success(t('admin.deliverySlotCreated'));
      router.refresh();
    } catch (error) {
      setCreateError(resolveApiError(error, t));
    } finally {
      setCreating(false);
    }
  }

  return (
    <section className="space-y-5">
      <div className="surface-card space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Power className="h-5 w-5 text-primary" aria-hidden="true" />
              {t('admin.deliveryTitle')}
            </h2>
            <p className="text-sm text-muted-foreground">{t('admin.deliveryDesc')}</p>
          </div>
          <Badge variant={enabled ? 'success' : 'secondary'}>
            {enabled ? t('admin.deliveryEnabledOn') : t('admin.deliveryEnabledOff')}
          </Badge>
        </div>

        <label className="flex cursor-pointer items-start gap-3 rounded-md border border-border p-4">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => void toggleDelivery(event.target.checked)}
            disabled={savingToggle}
            className="mt-1 h-4 w-4 accent-primary"
          />
          <span className="space-y-1 text-sm">
            <span className="block font-medium">{t('admin.deliveryEnabledLabel')}</span>
            <span className="block text-muted-foreground">{t('admin.deliveryEnabledDesc')}</span>
          </span>
        </label>
        <FieldError message={toggleError} />
      </div>

      <div className="surface-card space-y-4 p-5">
        <div className="space-y-1">
          <h3 className="flex items-center gap-2 text-base font-semibold">
            <Clock className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('admin.deliverySlotsTitle')}
          </h3>
          <p className="text-sm text-muted-foreground">{t('admin.deliverySlotsDesc')}</p>
        </div>

        <div className="flex flex-wrap items-end gap-2 rounded-md border border-dashed border-border p-3">
          <div>
            <Label htmlFor="new-delivery-time">{t('admin.deliverySlotTime')}</Label>
            <Input
              id="new-delivery-time"
              type="time"
              value={newTime}
              onChange={(event) => setNewTime(event.target.value)}
              className="max-w-[180px]"
            />
          </div>
          <Button type="button" onClick={() => void createSlot()} isLoading={creating}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('admin.deliverySlotAdd')}
          </Button>
        </div>
        <FieldError message={createError} />

        {slots.length === 0 ? (
          <div className="space-y-1 rounded-md border border-dashed border-border p-4 text-sm">
            <p className="font-medium">{t('admin.deliverySlotEmpty')}</p>
            <p className="text-muted-foreground">{t('admin.deliverySlotEmptyDesc')}</p>
          </div>
        ) : (
          <ul className="space-y-3">
            {slots.map((slot) => {
              const draft = drafts[slot.id] ?? toDraft(slot);
              const busy = savingId === slot.id || deletingId === slot.id;

              return (
                <li key={slot.id} className="space-y-2 rounded-md border border-border p-4">
                  <div className="flex flex-wrap items-end gap-3">
                    <div>
                      <Label htmlFor={`delivery-time-${slot.id}`}>
                        {t('admin.deliverySlotTime')}
                      </Label>
                      <Input
                        id={`delivery-time-${slot.id}`}
                        type="time"
                        value={draft.time}
                        onChange={(event) =>
                          updateDraft(slot.id, { time: event.target.value })
                        }
                        disabled={busy}
                        className="max-w-[160px]"
                      />
                    </div>
                    <label className="flex h-10 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={draft.isActive}
                        onChange={(event) =>
                          updateDraft(slot.id, { isActive: event.target.checked })
                        }
                        disabled={busy}
                        className="h-4 w-4 accent-primary"
                      />
                      {t('admin.deliverySlotActive')}
                    </label>
                    <div className="ml-auto flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void deleteSlot(slot)}
                        isLoading={deletingId === slot.id}
                        disabled={busy}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        {t('admin.deliverySlotDelete')}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void saveSlot(slot)}
                        isLoading={savingId === slot.id}
                        disabled={busy}
                      >
                        <Save className="h-4 w-4" aria-hidden="true" />
                        {t('common.save')}
                      </Button>
                    </div>
                  </div>
                  <FieldError message={errors[slot.id] ?? null} />
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">{t('admin.deliverySlotHint')}</p>
      </div>
    </section>
  );
}

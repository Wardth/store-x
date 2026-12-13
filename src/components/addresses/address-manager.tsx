'use client';

import { MapPin, Plus, Star, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Badge, EmptyState } from '@/components/ui/feedback';
import { FieldError, Input, Label, Textarea } from '@/components/ui/input';
import { apiFetch, resolveApiError } from '@/lib/api-client';
import { formatPhoneInput, LOCAL_MOBILE_MAX_LENGTH } from '@/lib/phone';
import { cn } from '@/lib/utils';
import type { Address } from '@/types';

interface AddressFormValues {
  label: string;
  recipientName: string;
  phone: string;
  province: string;
  city: string;
  district: string;
  postalCode: string;
  detail: string;
  isDefault: boolean;
}

const EMPTY_FORM: AddressFormValues = {
  label: '',
  recipientName: '',
  phone: '',
  province: '',
  city: '',
  district: '',
  postalCode: '',
  detail: '',
  isDefault: false,
};

function toFormValues(address: Address): AddressFormValues {
  return {
    label: address.label,
    recipientName: address.recipient_name,
    phone: formatPhoneInput(address.phone),
    province: address.province,
    city: address.city,
    district: address.district,
    postalCode: address.postal_code,
    detail: address.detail,
    isDefault: address.is_default,
  };
}

export function AddressManager({ addresses }: { addresses: Address[] }) {
  const { t } = useTranslation();
  const router = useRouter();

  const [formOpen, setFormOpen] = useState(addresses.length === 0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [values, setValues] = useState<AddressFormValues>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);

  function update<K extends keyof AddressFormValues>(key: K, value: AddressFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function openCreate() {
    setEditingId(null);
    setValues(EMPTY_FORM);
    setError(null);
    setFormOpen(true);
  }

  function openEdit(address: Address) {
    setEditingId(address.id);
    setValues(toFormValues(address));
    setError(null);
    setFormOpen(true);
  }

  function closeForm() {
    setEditingId(null);
    setValues(EMPTY_FORM);
    setError(null);
    setFormOpen(false);
  }

  async function saveAddress() {
    if (isSaving) return;

    setIsSaving(true);
    setError(null);
    try {
      if (editingId) {
        await apiFetch<Address>(`/api/addresses/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(values),
        });
      } else {
        await apiFetch<Address>('/api/addresses', {
          method: 'POST',
          body: JSON.stringify(values),
        });
      }
      toast.success(t('toast.addressSaved'));
      closeForm();
      router.refresh();
    } catch (saveError) {
      setError(resolveApiError(saveError, t));
    } finally {
      setIsSaving(false);
    }
  }

  async function makeDefault(address: Address) {
    if (pendingId) return;
    setPendingId(address.id);
    try {
      await apiFetch<{ id: string }>(`/api/addresses/${address.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isDefault: true }),
      });
      router.refresh();
    } catch (mutationError) {
      toast.error(resolveApiError(mutationError, t));
    } finally {
      setPendingId(null);
    }
  }

  async function removeAddress(address: Address) {
    if (pendingId) return;
    if (!window.confirm(t('address.deleteConfirm'))) return;

    setPendingId(address.id);
    try {
      await apiFetch<{ id: string }>(`/api/addresses/${address.id}`, { method: 'DELETE' });
      toast.success(t('toast.addressDeleted'));
      router.refresh();
    } catch (mutationError) {
      toast.error(resolveApiError(mutationError, t));
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">{t('address.title')}</h2>
          <Button type="button" variant="outline" size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('address.add')}
          </Button>
        </div>

        {addresses.length === 0 ? (
          <EmptyState
            icon={<MapPin className="h-8 w-8" aria-hidden="true" />}
            title={t('address.empty')}
            description={t('address.emptyDesc')}
            action={
              <Button type="button" onClick={openCreate}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t('address.add')}
              </Button>
            }
          />
        ) : (
          <ul className="space-y-3">
            {addresses.map((address) => (
              <li
                key={address.id}
                className={cn(
                  'surface-card space-y-3 p-5',
                  editingId === address.id && 'border-primary',
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{address.label}</p>
                  {address.is_default ? (
                    <Badge variant="secondary">{t('address.default')}</Badge>
                  ) : null}
                </div>
                <div className="space-y-0.5 text-sm text-muted-foreground">
                  <p className="text-foreground">
                    {address.recipient_name} · {formatPhoneInput(address.phone)}
                  </p>
                  <p>{address.detail}</p>
                  <p>
                    {address.district}, {address.city}, {address.province} {address.postal_code}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                  <Button type="button" variant="outline" size="sm" onClick={() => openEdit(address)}>
                    {t('common.edit')}
                  </Button>
                  {!address.is_default ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void makeDefault(address)}
                      isLoading={pendingId === address.id}
                    >
                      <Star className="h-4 w-4" aria-hidden="true" />
                      {t('address.setDefault')}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    onClick={() => void removeAddress(address)}
                    disabled={pendingId === address.id}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    {t('common.delete')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-4">
        {formOpen ? (
          <section className="surface-card space-y-3 p-5">
            <h2 className="text-base font-semibold">
              {editingId ? t('address.formTitleEdit') : t('address.formTitleAdd')}
            </h2>

            <div className="space-y-2">
              <Label htmlFor="address-label">{t('address.label')}</Label>
              <Input
                id="address-label"
                value={values.label}
                onChange={(event) => update('label', event.target.value)}
                placeholder={t('address.labelPlaceholder')}
                maxLength={40}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="address-recipient">{t('address.recipient')}</Label>
              <Input
                id="address-recipient"
                value={values.recipientName}
                onChange={(event) => update('recipientName', event.target.value)}
                placeholder={t('address.recipientPlaceholder')}
                maxLength={80}
                autoComplete="name"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="address-phone">{t('address.phone')}</Label>
              <Input
                id="address-phone"
                value={values.phone}
                onChange={(event) => update('phone', formatPhoneInput(event.target.value))}
                placeholder={t('address.phonePlaceholder')}
                inputMode="tel"
                maxLength={LOCAL_MOBILE_MAX_LENGTH}
                autoComplete="tel"
              />
              <p className="text-xs text-muted-foreground">{t('address.phoneHint')}</p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="address-province">{t('address.province')}</Label>
                <Input
                  id="address-province"
                  value={values.province}
                  onChange={(event) => update('province', event.target.value)}
                  maxLength={80}
                  autoComplete="address-level1"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="address-city">{t('address.city')}</Label>
                <Input
                  id="address-city"
                  value={values.city}
                  onChange={(event) => update('city', event.target.value)}
                  maxLength={80}
                  autoComplete="address-level2"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="address-district">{t('address.district')}</Label>
                <Input
                  id="address-district"
                  value={values.district}
                  onChange={(event) => update('district', event.target.value)}
                  maxLength={80}
                  autoComplete="address-level3"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="address-postal">{t('address.postalCode')}</Label>
                <Input
                  id="address-postal"
                  value={values.postalCode}
                  onChange={(event) =>
                    update('postalCode', event.target.value.replace(/\D/g, '').slice(0, 5))
                  }
                  inputMode="numeric"
                  maxLength={5}
                  autoComplete="postal-code"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="address-detail">{t('address.detail')}</Label>
              <Textarea
                id="address-detail"
                value={values.detail}
                onChange={(event) => update('detail', event.target.value)}
                placeholder={t('address.detailPlaceholder')}
                rows={3}
                maxLength={300}
              />
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={values.isDefault}
                onChange={(event) => update('isDefault', event.target.checked)}
                className="h-4 w-4 rounded border-input accent-primary"
              />
              {t('address.setDefault')}
            </label>

            <FieldError message={error} />

            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => void saveAddress()} isLoading={isSaving}>
                {isSaving ? t('common.saving') : t('address.save')}
              </Button>
              {addresses.length > 0 ? (
                <Button type="button" variant="ghost" onClick={closeForm}>
                  {t('common.cancel')}
                </Button>
              ) : null}
            </div>
          </section>
        ) : (
          <section className="surface-card space-y-3 p-5">
            <h2 className="text-base font-semibold">{t('address.add')}</h2>
            <p className="text-sm text-muted-foreground">{t('address.subtitle')}</p>
            <Button type="button" variant="outline" className="w-full" onClick={openCreate}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('address.add')}
            </Button>
          </section>
        )}
      </div>
    </div>
  );
}

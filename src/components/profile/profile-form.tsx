'use client';

import { LogOut, ShieldCheck, User } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { useSession } from '@/components/auth/session-provider';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/feedback';
import { FieldError, Input, Label } from '@/components/ui/input';
import type { AppLanguage } from '@/i18n/config';
import { apiFetch, resolveApiError } from '@/lib/api-client';
import { money } from '@/lib/localized';
import { formatPhoneInput } from '@/lib/phone';
import { formatNumber } from '@/lib/utils';
import type { SessionUser } from '@/types';

export function ProfileForm({
  user,
  language,
  memberSince,
  stats,
}: {
  user: SessionUser;
  language: AppLanguage;
  memberSince: string;
  stats: { orderCount: number; totalSpent: number };
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { logout, isLoggingOut } = useSession();

  const [fullName, setFullName] = useState(user.fullName);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const isDirty = fullName.trim() !== user.fullName && fullName.trim().length >= 2;

  async function handleSave() {
    if (isSaving) return;

    setIsSaving(true);
    setError(null);
    try {
      await apiFetch<{ user: SessionUser }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName: fullName.trim() }),
      });
      toast.success(t('toast.profileSaved'));
      router.refresh();
    } catch (saveError) {
      setError(resolveApiError(saveError, t));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <section className="surface-card space-y-4 p-5">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <User className="h-4 w-4 text-primary" aria-hidden="true" />
          {t('profile.personalInfo')}
        </h2>

        <div className="space-y-2">
          <Label htmlFor="full-name">{t('profile.name')}</Label>
          <Input
            id="full-name"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            maxLength={80}
            autoComplete="name"
            aria-invalid={Boolean(error)}
          />
          <FieldError message={error} />
        </div>

        {user.email ? (
          <div className="space-y-2">
            <Label htmlFor="email">{t('profile.email')}</Label>
            <Input id="email" type="email" value={user.email} readOnly disabled />
            <p className="text-xs text-muted-foreground">{t('profile.emailImmutable')}</p>
          </div>
        ) : null}

        {user.phone ? (
          <div className="space-y-2">
            <Label htmlFor="phone">{t('profile.phone')}</Label>
            <Input id="phone" value={formatPhoneInput(user.phone)} readOnly disabled />
            <p className="text-xs text-muted-foreground">{t('profile.phoneImmutable')}</p>
          </div>
        ) : null}

        <div className="space-y-1">
          <p className="text-sm font-medium">{t('profile.role')}</p>
          <Badge variant={user.role === 'owner' ? 'accent' : 'secondary'}>
            {user.role === 'owner' ? t('profile.roleOwner') : t('profile.roleCustomer')}
          </Badge>
          <p className="text-xs text-muted-foreground">{t('profile.roleNote')}</p>
        </div>

        <Button type="button" onClick={() => void handleSave()} disabled={!isDirty} isLoading={isSaving}>
          {isSaving ? t('common.saving') : t('profile.save')}
        </Button>
      </section>

      <aside className="space-y-4">
        <section className="surface-card space-y-3 p-5 text-sm">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">
            {t('profile.memberSince', { date: memberSince })}
          </p>
          <dl className="grid grid-cols-2 gap-3">
            <div>
              <dt className="text-xs text-muted-foreground">{t('profile.statsOrders')}</dt>
              <dd className="text-lg font-semibold">{formatNumber(stats.orderCount, language)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{t('profile.statsSpent')}</dt>
              <dd className="text-lg font-semibold text-primary">
                {money(language, stats.totalSpent)}
              </dd>
            </div>
          </dl>
        </section>

        <section className="surface-card space-y-3 p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
            {t('profile.logout')}
          </h2>
          <p className="text-xs text-muted-foreground">{t('profile.logoutDesc')}</p>
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => void logout()}
            isLoading={isLoggingOut}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            {t('profile.logout')}
          </Button>
          <p className="text-xs text-muted-foreground">{t('profile.securityNote')}</p>
        </section>
      </aside>
    </div>
  );
}

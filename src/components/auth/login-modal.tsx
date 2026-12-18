'use client';

import { Mail, ShieldCheck } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { useSession } from '@/components/auth/session-provider';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { FieldError, Input, Label } from '@/components/ui/input';
import { storeConfig } from '@/config/store-config';
import { apiFetch, resolveApiError } from '@/lib/api-client';
import { EMAIL_MAX_LENGTH, isValidEmail, normalizeEmail } from '@/lib/email';
import type { SessionUser } from '@/types';

interface EmailLoginResponse {
  user: SessionUser;
}

export function LoginModal({ open, onDismiss }: { open: boolean; onDismiss: () => void }) {
  const { t } = useTranslation();
  const { onAuthenticated } = useSession();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [touched, setTouched] = useState({ name: false, email: false });

  // Inline errors only appear after the field was blurred or a submit was
  // attempted, so typing "a" does not immediately flash a red error.
  const emailError = useMemo(() => {
    if (!touched.email || !email) return null;
    return isValidEmail(email) ? null : t('validation.emailInvalid');
  }, [email, t, touched.email]);

  const nameError = useMemo(() => {
    if (!touched.name || !fullName) return null;
    return fullName.trim().length >= 2 ? null : t('validation.nameMin');
  }, [fullName, t, touched.name]);

  function resetForm() {
    setFullName('');
    setEmail('');
    setError(null);
    setTouched({ name: false, email: false });
  }

  /**
   * One form for both flows: the server auto-registers an unknown email as a new
   * customer, and auto-logs-in a known email with its stored profile (the stored
   * name wins). The name is mandatory only for a new registration — the server
   * enforces that and answers `validation.nameMin`, which is shown below the
   * form — so a returning customer can sign in with just their email.
   * `POST /api/auth/email` creates the Supabase Auth account already confirmed,
   * so there is no OTP/confirmation-code step in either case.
   */
  async function handleSignIn(event?: FormEvent) {
    event?.preventDefault();
    if (isSubmitting) return;

    setTouched({ name: true, email: true });

    const trimmedName = fullName.trim();
    if (trimmedName.length === 1) {
      setError(t('validation.nameMin'));
      return;
    }
    if (!isValidEmail(email)) {
      setError(t('validation.emailInvalid'));
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const data = await apiFetch<EmailLoginResponse>('/api/auth/email', {
        method: 'POST',
        body: JSON.stringify({ fullName: trimmedName, email: normalizeEmail(email) }),
      });
      onAuthenticated(data.user);
      resetForm();
    } catch (caught) {
      setError(resolveApiError(caught, t));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          resetForm();
          onDismiss();
        }
      }}
    >
      <DialogContent className="max-w-md" aria-describedby="login-modal-description">
        <div className="mb-5 flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-md bg-primary/10 text-primary">
            <Mail className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <DialogTitle className="text-lg">
              {t('auth.modalTitle', { store: storeConfig.name })}
            </DialogTitle>
            <DialogDescription id="login-modal-description" className="text-sm">
              {t('auth.modalSubtitle')}
            </DialogDescription>
          </div>
        </div>

        <form onSubmit={handleSignIn} className="space-y-4" noValidate>
          <div>
            <Label htmlFor="login-name" required>
              {t('auth.nameLabel')}
            </Label>
            <Input
              id="login-name"
              name="name"
              autoComplete="name"
              value={fullName}
              onChange={(event) => {
                setFullName(event.target.value);
                setError(null);
              }}
              onBlur={() => setTouched((current) => ({ ...current, name: true }))}
              placeholder={t('auth.namePlaceholder')}
              maxLength={80}
              aria-invalid={Boolean(nameError)}
              required
            />
            <FieldError message={nameError} />
          </div>

          <div>
            <Label htmlFor="login-email" required>
              {t('auth.emailLabel')}
            </Label>
            <Input
              id="login-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                setError(null);
              }}
              onBlur={() => setTouched((current) => ({ ...current, email: true }))}
              placeholder={t('auth.emailPlaceholder')}
              maxLength={EMAIL_MAX_LENGTH}
              aria-invalid={Boolean(emailError)}
              required
            />
            {emailError ? (
              <FieldError message={emailError} />
            ) : (
              <p className="mt-1.5 text-xs text-muted-foreground">{t('auth.emailHint')}</p>
            )}
          </div>

          <Button type="submit" size="lg" className="w-full" isLoading={isSubmitting}>
            {isSubmitting ? t('auth.submittingLogin') : t('auth.submitLogin')}
          </Button>

          <FieldError message={error} />
        </form>

        <div className="mt-5 flex flex-col gap-3 border-t border-border pt-4 text-xs text-muted-foreground">
          <p className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {t('auth.secureNote')}
          </p>
          <button
            type="button"
            onClick={onDismiss}
            className="self-start text-sm font-medium text-foreground underline-offset-4 hover:underline"
          >
            {t('common.continueShopping')}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}


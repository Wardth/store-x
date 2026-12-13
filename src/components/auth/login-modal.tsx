'use client';

import { Lock, ShieldCheck } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { useSession } from '@/components/auth/session-provider';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { FieldError, Input, Label } from '@/components/ui/input';
import { storeConfig } from '@/config/store-config';
import { ApiClientError, apiFetch, resolveApiError } from '@/lib/api-client';
import { formatPhoneInput, isValidLocalPhone, LOCAL_MOBILE_MAX_LENGTH } from '@/lib/phone';
import type { SessionUser } from '@/types';

interface SendOtpResponse {
  devCode: string | null;
  expiresInSeconds: number;
  resendCooldownSeconds: number;
}

interface VerifyOtpResponse {
  user: SessionUser;
}

const OTP_PATTERN = /^\d{6}$/;

export function LoginModal({ open, onDismiss }: { open: boolean; onDismiss: () => void }) {
  const { t } = useTranslation();
  const { onAuthenticated } = useSession();

  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [touched, setTouched] = useState({ name: false, phone: false });
  const otpInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    if (step === 'otp') otpInputRef.current?.focus();
  }, [step]);

  // Inline errors only appear after the field was blurred or a submit was
  // attempted, so typing "0812" does not immediately flash a red error.
  const phoneError = useMemo(() => {
    if (!touched.phone || !phone) return null;
    return isValidLocalPhone(phone) ? null : t('validation.phoneInvalid');
  }, [phone, t, touched.phone]);

  const nameError = useMemo(() => {
    if (!touched.name || !fullName) return null;
    return fullName.trim().length >= 2 ? null : t('validation.nameMin');
  }, [fullName, t, touched.name]);

  function resetForm() {
    setStep('phone');
    setFullName('');
    setPhone('');
    setCode('');
    setError(null);
    setCooldown(0);
    setTouched({ name: false, phone: false });
  }

  /**
   * Requests an OTP and, when the API echoes the code back (DEMO_MODE / OTP dev
   * mode), signs the buyer in right away instead of showing a second screen.
   * The OTP step only appears when a real SMS gateway is configured.
   */
  async function handleSignIn(event?: FormEvent) {
    event?.preventDefault();
    if (isSubmitting) return;

    setTouched({ name: true, phone: true });

    if (fullName.trim().length < 2) {
      setError(t('validation.nameMin'));
      return;
    }
    if (!isValidLocalPhone(phone)) {
      setError(t('validation.phoneInvalid'));
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const sent = await apiFetch<SendOtpResponse>('/api/auth/otp/send', {
        method: 'POST',
        body: JSON.stringify({ fullName: fullName.trim(), phone }),
      });

      setCooldown(sent.resendCooldownSeconds);

      if (sent.devCode) {
        try {
          const verified = await apiFetch<VerifyOtpResponse>('/api/auth/otp/verify', {
            method: 'POST',
            body: JSON.stringify({ phone, code: sent.devCode }),
          });
          onAuthenticated(verified.user);
          resetForm();
          return;
        } catch (caught) {
          // The code was already issued, so resending would hit the rate limit:
          // fall back to the manual OTP screen instead of stranding the buyer.
          setError(resolveApiError(caught, t));
          setStep('otp');
          setCode('');
          return;
        }
      }

      setStep('otp');
      setCode('');
    } catch (caught) {
      setError(resolveApiError(caught, t));
      if (caught instanceof ApiClientError && caught.retryAfterSeconds) {
        setCooldown(caught.retryAfterSeconds);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleVerify(event: FormEvent) {
    event.preventDefault();
    if (isSubmitting) return;
    if (!OTP_PATTERN.test(code)) {
      setError(t('validation.otpInvalid'));
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const data = await apiFetch<VerifyOtpResponse>('/api/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ phone, code }),
      });
      onAuthenticated(data.user);
      resetForm();
    } catch (caught) {
      setError(resolveApiError(caught, t));
      setCode('');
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
            {step === 'phone' ? (
              <Lock className="h-5 w-5" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            )}
          </span>
          <div>
            <DialogTitle className="text-lg">
              {step === 'phone'
                ? t('auth.modalTitle', { store: storeConfig.name })
                : t('auth.otpTitle')}
            </DialogTitle>
            <DialogDescription id="login-modal-description" className="text-sm">
              {step === 'phone' ? t('auth.modalSubtitle') : t('auth.otpSubtitle', { phone })}
            </DialogDescription>
          </div>
        </div>

        {step === 'phone' ? (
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
                onChange={(event) => setFullName(event.target.value)}
                onBlur={() => setTouched((current) => ({ ...current, name: true }))}
                placeholder={t('auth.namePlaceholder')}
                maxLength={80}
                aria-invalid={Boolean(nameError)}
                required
              />
              <FieldError message={nameError} />
            </div>

            <div>
              <Label htmlFor="login-phone" required>
                {t('auth.phoneLabel')}
              </Label>
              <Input
                id="login-phone"
                name="tel"
                type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                value={phone}
                onChange={(event) => setPhone(formatPhoneInput(event.target.value))}
                onBlur={() => setTouched((current) => ({ ...current, phone: true }))}
                placeholder={t('auth.phonePlaceholder')}
                maxLength={LOCAL_MOBILE_MAX_LENGTH}
                aria-invalid={Boolean(phoneError)}
                required
              />
              <p className="mt-1.5 text-xs text-muted-foreground">{t('auth.phoneHint')}</p>
            </div>

            <FieldError message={error} />

            <Button type="submit" size="lg" className="w-full" isLoading={isSubmitting}>
              {isSubmitting ? t('auth.submittingLogin') : t('auth.submitLogin')}
            </Button>
          </form>
        ) : (
          <form onSubmit={handleVerify} className="space-y-4" noValidate>
            <div>
              <Label htmlFor="login-otp" required>
                {t('auth.otpLabel')}
              </Label>
              <Input
                ref={otpInputRef}
                id="login-otp"
                name="one-time-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder={t('auth.otpPlaceholder')}
                className="text-center text-lg tracking-[0.5em]"
                aria-invalid={Boolean(error)}
                required
              />
            </div>

            <FieldError message={error} />

            <Button type="submit" size="lg" className="w-full" isLoading={isSubmitting}>
              {isSubmitting ? t('auth.verifying') : t('auth.verify')}
            </Button>

            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <button
                type="button"
                onClick={() => {
                  setStep('phone');
                  setError(null);
                  setCode('');
                }}
                className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                {t('auth.changeNumber')}
              </button>
              <button
                type="button"
                disabled={cooldown > 0 || isSubmitting}
                onClick={() => void handleSignIn()}
                className="text-primary underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
              >
                {cooldown > 0 ? t('auth.resendCountdown', { seconds: cooldown }) : t('auth.resend')}
              </button>
            </div>
          </form>
        )}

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


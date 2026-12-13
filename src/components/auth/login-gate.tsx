'use client';

import { useEffect, useState } from 'react';

import { LoginModal } from '@/components/auth/login-modal';
import { useSession } from '@/components/auth/session-provider';
import { storeConfig } from '@/config/store-config';

const DISMISS_KEY = 'bj_login_prompt_dismissed';

/**
 * Shows the login dialog shortly after landing (`storeConfig.session.loginModalDelayMs`)
 * for anonymous buyers, and whenever the navbar/login gate calls `openLogin()`.
 * Buyers who already hold a valid session cookie never see it: the server resolves
 * the cookie into `initialUser`, so `user` is set and the auto-open effect bails out.
 * The dialog is dismissible (X, Escape, backdrop, or "continue shopping"); dismissal
 * is remembered for the current browser session only, so it reappears on the next
 * visit while the session stays invalid.
 */
export function LoginGate() {
  const { user, loginOpen, openLogin, closeLogin } = useSession();
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    let stored = false;
    try {
      stored = window.sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      stored = false;
    }
    setDismissed(stored);
  }, []);

  useEffect(() => {
    if (user || dismissed) return;
    if (loginOpen) return;

    const timer = window.setTimeout(() => openLogin(), storeConfig.session.loginModalDelayMs);
    return () => window.clearTimeout(timer);
  }, [user, dismissed, loginOpen, openLogin]);

  function handleDismiss() {
    setDismissed(true);
    closeLogin();
    try {
      window.sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Private mode: the modal simply appears again on the next page load.
    }
  }

  return <LoginModal open={loginOpen && !user} onDismiss={handleDismiss} />;
}

'use client';

import { useRouter } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { storeConfig } from '@/config/store-config';
import { apiFetch } from '@/lib/api-client';
import { emitCartUpdated } from '@/lib/cart-events';
import type { SessionUser } from '@/types';

interface SessionContextValue {
  user: SessionUser | null;
  isAuthenticated: boolean;
  loginOpen: boolean;
  isLoggingOut: boolean;
  openLogin: () => void;
  closeLogin: () => void;
  onAuthenticated: (user: SessionUser) => void;
  logout: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({
  initialUser,
  children,
}: {
  initialUser: SessionUser | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const [user, setUser] = useState<SessionUser | null>(initialUser);
  const [loginOpen, setLoginOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const loggingOutRef = useRef(false);

  // Keep the UI in sync when the server session is refreshed by a navigation.
  useEffect(() => {
    setUser(initialUser);
  }, [initialUser]);

  const openLogin = useCallback(() => setLoginOpen(true), []);
  const closeLogin = useCallback(() => setLoginOpen(false), []);

  const onAuthenticated = useCallback(
    (nextUser: SessionUser) => {
      setUser(nextUser);
      setLoginOpen(false);
      toast.success(t('toast.loginSuccess'));
      router.refresh();
    },
    [router, t],
  );

  const logout = useCallback(async () => {
    if (loggingOutRef.current) return;
    loggingOutRef.current = true;
    setIsLoggingOut(true);
    try {
      await apiFetch<{ success: boolean }>('/api/auth/logout', { method: 'POST' });
    } catch {
      // The cookie is cleared server-side even if the call fails; continue.
    } finally {
      loggingOutRef.current = false;
      setIsLoggingOut(false);
      emitCartUpdated(0);
      setUser(null);
      toast.success(t('toast.logoutSuccess'));
      router.push('/');
      router.refresh();
    }
  }, [router, t]);

  // Session heartbeat: detects a revoked/expired session without a page reload.
  useEffect(() => {
    if (!user) return;

    const interval = window.setInterval(async () => {
      try {
        const data = await apiFetch<{ user: SessionUser | null }>('/api/auth/session');
        if (!data.user) {
          emitCartUpdated(0);
          setUser(null);
          toast.error(t('auth.sessionExpired'));
        }
      } catch {
        // Network hiccups must not sign the buyer out.
      }
    }, storeConfig.session.heartbeatIntervalMs);

    return () => window.clearInterval(interval);
  }, [user, t]);

  const value = useMemo<SessionContextValue>(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      loginOpen,
      isLoggingOut,
      openLogin,
      closeLogin,
      onAuthenticated,
      logout,
    }),
    [user, loginOpen, isLoggingOut, openLogin, closeLogin, onAuthenticated, logout],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) throw new Error('useSession must be used inside <SessionProvider>');
  return context;
}

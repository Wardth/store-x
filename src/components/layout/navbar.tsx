'use client';

import { ChevronDown, HardHat, LogIn, LogOut, MapPin, Menu, Package, Search, ShoppingCart, Store, User } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { useSession } from '@/components/auth/session-provider';
import { LanguageSwitcher } from '@/components/layout/language-switcher';
import { MobileMenu } from '@/components/layout/mobile-menu';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { storeConfig } from '@/config/store-config';
import { apiFetch } from '@/lib/api-client';
import { subscribeCartUpdated } from '@/lib/cart-events';
import { cn } from '@/lib/utils';

export function Navbar({ initialCartCount }: { initialCartCount: number }) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const { user, openLogin, logout, isLoggingOut, isAuthenticated } = useSession();
  const userId = user?.id ?? null;

  const [cartCount, setCartCount] = useState(user ? initialCartCount : 0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const previousUserIdRef = useRef<string | null>(userId);

  // The badge belongs to the signed-in buyer's server cart. Clear it immediately
  // on logout/session expiry and reload the next buyer's cart after login so the
  // cached layout payload can never leak the previous buyer's count.
  useEffect(() => {
    const previousUserId = previousUserIdRef.current;
    previousUserIdRef.current = userId;

    if (previousUserId === userId) return;

    if (!userId) {
      setCartCount(0);
      return;
    }

    let cancelled = false;
    setCartCount(0);
    void apiFetch<{ itemCount: number }>('/api/cart')
      .then((cart) => {
        if (!cancelled) setCartCount(cart.itemCount);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [userId]);

  // The dropdown must never survive a navigation: it is rendered by the layout,
  // which keeps its state across route changes.
  useEffect(() => {
    setAccountOpen(false);
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!accountOpen) return;

    function handlePointerDown(event: MouseEvent | TouchEvent) {
      const target = event.target as Node | null;
      if (target && accountRef.current?.contains(target)) return;
      setAccountOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setAccountOpen(false);
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [accountOpen]);

  useEffect(() => {
    let cancelled = false;
    const unsubscribe = subscribeCartUpdated((count) => {
      if (cancelled) return;
      if (!userId) {
        setCartCount(0);
        return;
      }
      if (typeof count === 'number') {
        setCartCount(count);
        return;
      }
      void apiFetch<{ itemCount: number }>('/api/cart')
        .then((cart) => {
          if (!cancelled) setCartCount(cart.itemCount);
        })
        .catch(() => undefined);
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [userId]);

  const links = useMemo(() => {
    const base = [
      { href: '/', label: t('nav.home') },
      { href: '/products', label: t('nav.products') },
      { href: '/promos', label: t('nav.promos') },
    ];
    if (isAuthenticated) base.push({ href: '/orders', label: t('nav.orders') });
    if (user?.role === 'owner') base.push({ href: '/admin/products', label: t('admin.navStore') });
    return base.map((link) => ({
      ...link,
      active: link.href === '/' ? pathname === '/' : pathname.startsWith(link.href),
    }));
  }, [isAuthenticated, pathname, t, user]);

  const visibleCartCount = userId ? cartCount : 0;

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="container flex h-16 items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden"
          aria-label={t('nav.openMenu')}
          onClick={() => setMenuOpen(true)}
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </Button>

        <Link href="/" className="flex items-center gap-2.5" aria-label={storeConfig.name}>
          <span className="grid h-9 w-9 place-items-center rounded-md bg-primary text-primary-foreground shadow-sm">
            <HardHat className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="hidden flex-col leading-none sm:flex">
            <span className="text-base font-semibold tracking-tight">{storeConfig.name}</span>
            <span className="text-[11px] text-muted-foreground">Material Bangunan</span>
          </span>
        </Link>

        <Suspense
          fallback={<div className="relative ml-2 hidden h-9 flex-1 md:block" aria-hidden="true" />}
        >
          <NavbarSearch />
        </Suspense>

        <nav className="hidden items-center gap-1 lg:flex" aria-label={t('nav.menu')}>
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={link.active ? 'page' : undefined}
              className={cn(
                'rounded-md px-3 py-2 text-sm font-medium transition-colors',
                link.active
                  ? 'bg-primary/10 text-primary'
                  : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
              )}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1.5">
          <LanguageSwitcher className="hidden lg:block" />

          <Link
            href="/cart"
            aria-label={`${t('nav.cart')} (${visibleCartCount})`}
            onClick={(event) => {
              if (user) return;
              if (
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey ||
                event.button !== 0
              ) {
                return;
              }
              event.preventDefault();
              openLogin();
            }}
            className="relative grid h-10 w-10 place-items-center rounded-md text-foreground transition-colors hover:bg-secondary"
          >
            <ShoppingCart className="h-5 w-5" aria-hidden="true" />
            {visibleCartCount > 0 ? (
              <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-[11px] font-semibold text-primary-foreground">
                {visibleCartCount > 99 ? '99+' : visibleCartCount}
              </span>
            ) : null}
          </Link>

          {user ? (
            <div ref={accountRef} className="relative hidden lg:block">
              <button
                type="button"
                onClick={() => setAccountOpen((open) => !open)}
                aria-haspopup="menu"
                aria-expanded={accountOpen}
                aria-controls="account-menu"
                className="flex h-10 items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors hover:bg-secondary"
              >
                <User className="h-4 w-4" aria-hidden="true" />
                <span className="max-w-[9rem] truncate">{user.fullName.split(' ')[0]}</span>
                <ChevronDown
                  className={cn(
                    'h-3.5 w-3.5 text-muted-foreground transition-transform',
                    accountOpen && 'rotate-180',
                  )}
                  aria-hidden="true"
                />
              </button>

              {accountOpen ? (
                <div
                  id="account-menu"
                  role="menu"
                  aria-label={t('nav.account')}
                  className="absolute right-0 top-12 w-56 rounded-lg border border-border bg-popover p-1.5 text-popover-foreground shadow-lift"
                >
                  <AccountMenuItem href="/profile" icon={User} label={t('nav.profile')} onSelect={() => setAccountOpen(false)} />
                  <AccountMenuItem href="/orders" icon={Package} label={t('nav.orders')} onSelect={() => setAccountOpen(false)} />
                  <AccountMenuItem href="/addresses" icon={MapPin} label={t('nav.addresses')} onSelect={() => setAccountOpen(false)} />
                  {user?.role === 'owner' ? (
                    <AccountMenuItem
                      href="/admin/products"
                      icon={Store}
                      label={t('admin.navStore')}
                      onSelect={() => setAccountOpen(false)}
                    />
                  ) : null}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAccountOpen(false);
                      void logout();
                    }}
                    disabled={isLoggingOut}
                    className="mt-1 flex w-full items-center gap-2 rounded-sm border-t border-border px-3 py-2 text-sm text-destructive hover:bg-destructive/10 disabled:opacity-60"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    {t('nav.logout')}
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <Button size="sm" className="hidden lg:inline-flex" onClick={openLogin}>
              <LogIn className="h-4 w-4" aria-hidden="true" />
              {t('nav.login')}
            </Button>
          )}
        </div>
      </div>

      <MobileMenu
        open={menuOpen}
        onOpenChange={setMenuOpen}
        links={links}
        user={user}
        onLogin={openLogin}
        onLogout={() => {
          setMenuOpen(false);
          void logout();
        }}
        isLoggingOut={isLoggingOut}
      />
    </header>
  );
}

function NavbarSearch() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(searchParams.get('q') ?? '');

  useEffect(() => {
    setQuery(searchParams.get('q') ?? '');
  }, [searchParams]);

  function handleSearch(event: FormEvent) {
    event.preventDefault();
    const trimmed = query.trim();
    router.push(trimmed ? `/products?q=${encodeURIComponent(trimmed)}` : '/products');
  }

  return (
    <form onSubmit={handleSearch} className="relative ml-2 hidden flex-1 md:block" role="search">
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t('nav.searchPlaceholder')}
        aria-label={t('common.search')}
        className="h-9 pl-9"
        maxLength={80}
      />
    </form>
  );
}

function AccountMenuItem({
  href,
  icon: Icon,
  label,
  onSelect,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  onSelect: () => void;
}) {
  return (
    <Link
      href={href}
      role="menuitem"
      onClick={onSelect}
      className="flex items-center gap-2 rounded-sm px-3 py-2 text-sm hover:bg-secondary"
    >
      <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      {label}
    </Link>
  );
}

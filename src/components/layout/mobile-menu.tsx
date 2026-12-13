'use client';

import { HardHat, LogIn, LogOut, User } from 'lucide-react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';

import { LanguageSwitcher } from '@/components/layout/language-switcher';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { storeConfig } from '@/config/store-config';
import type { SessionUser } from '@/types';

interface MobileMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  links: { href: string; label: string; active: boolean }[];
  user: SessionUser | null;
  onLogin: () => void;
  onLogout: () => void;
  isLoggingOut: boolean;
}

export function MobileMenu({
  open,
  onOpenChange,
  links,
  user,
  onLogin,
  onLogout,
  isLoggingOut,
}: MobileMenuProps) {
  const { t } = useTranslation();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="left-auto right-0 top-0 h-[100dvh] max-h-none w-[86%] max-w-xs translate-x-0 translate-y-0 rounded-none border-l border-border p-0 data-[state=open]:animate-slide-in-right sm:w-80"
        aria-describedby={undefined}
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
            <span className="grid h-8 w-8 place-items-center rounded-md bg-primary text-primary-foreground">
              <HardHat className="h-4 w-4" aria-hidden="true" />
            </span>
            {storeConfig.name}
          </DialogTitle>
          <LanguageSwitcher />
        </div>

        <nav className="flex flex-col gap-1 p-3" aria-label={t('nav.menu')}>
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => onOpenChange(false)}
              className={`rounded-md px-3 py-2.5 text-sm font-medium transition-colors ${
                link.active ? 'bg-primary/10 text-primary' : 'text-foreground hover:bg-secondary'
              }`}
              aria-current={link.active ? 'page' : undefined}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="mt-auto space-y-2 border-t border-border p-3">
          {user ? (
            <>
              <Link
                href="/profile"
                onClick={() => onOpenChange(false)}
                className="flex items-center gap-2 rounded-md px-3 py-2.5 text-sm font-medium hover:bg-secondary"
              >
                <User className="h-4 w-4" aria-hidden="true" />
                <span className="truncate">
                  {t('nav.hello')}, {user.fullName.split(' ')[0]}
                </span>
              </Link>
              <Button
                variant="outline"
                className="w-full"
                onClick={onLogout}
                isLoading={isLoggingOut}
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                {t('nav.logout')}
              </Button>
            </>
          ) : (
            <Button
              className="w-full"
              onClick={() => {
                onOpenChange(false);
                onLogin();
              }}
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              {t('nav.login')}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

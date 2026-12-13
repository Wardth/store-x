'use client';

import { ClipboardList, Package, TicketPercent, Truck } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';

const ADMIN_TABS = [
  { href: '/admin/products', labelKey: 'admin.navProducts', Icon: Package },
  { href: '/admin/orders', labelKey: 'admin.navOrders', Icon: ClipboardList },
  { href: '/admin/shipping', labelKey: 'admin.navShipping', Icon: Truck },
  { href: '/admin/promos', labelKey: 'admin.navPromos', Icon: TicketPercent },
] as const;

export function AdminNav() {
  const pathname = usePathname();
  const { t } = useTranslation();

  return (
    <nav
      aria-label={t('admin.navLabel')}
      className="flex flex-wrap gap-1.5 rounded-lg border border-border bg-card p-1.5"
    >
      {ADMIN_TABS.map(({ href, labelKey, Icon }) => {
        const isActive = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={isActive ? 'page' : undefined}
            className={cn(
              'inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors',
              isActive
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:bg-secondary hover:text-secondary-foreground',
            )}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {t(labelKey)}
          </Link>
        );
      })}
    </nav>
  );
}

import type { Metadata, Viewport } from 'next';
import { Suspense } from 'react';

import './globals.css';

import { LoginGate } from '@/components/auth/login-gate';
import { Footer } from '@/components/layout/footer';
import { Navbar } from '@/components/layout/navbar';
import { RouteProgress } from '@/components/layout/route-progress';
import { Providers } from '@/components/providers';
import { storeConfig } from '@/config/store-config';
import { getServerT } from '@/i18n/server';
import { getRequestLanguage } from '@/lib/language';
import { getSession } from '@/lib/session';
import { getCartItemCount } from '@/services/cart.service';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'),
  title: {
    default: `${storeConfig.name} — Material Bangunan Berkualitas`,
    template: `%s · ${storeConfig.name}`,
  },
  description:
    'Belanja semen, besi beton, keramik, cat, dan material bangunan lain dengan harga transparan. Pengiriman cepat ke lokasi proyek Anda.',
  applicationName: storeConfig.name,
  keywords: [
    'material bangunan',
    'toko bangunan online',
    'semen',
    'besi beton',
    'keramik',
    'cat',
    storeConfig.name.toLowerCase(),
    storeConfig.slug.replace('-', ' '),
  ],
  authors: [{ name: storeConfig.legalName }],
  openGraph: {
    type: 'website',
    locale: 'id_ID',
    siteName: storeConfig.name,
    title: `${storeConfig.name} — Material Bangunan Berkualitas`,
    description:
      'Material bangunan berkualitas dengan harga transparan dan pengiriman cepat ke lokasi proyek.',
  },
  robots: { index: true, follow: true },
  icons: {
    icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }],
    shortcut: ['/favicon.svg'],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#171717',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const language = getRequestLanguage();
  const session = await getSession();
  const t = getServerT(language);

  let cartCount = 0;
  if (session) {
    try {
      cartCount = await getCartItemCount(session.user.id);
    } catch {
      cartCount = 0;
    }
  }

  return (
    <html lang={language} dir="ltr" suppressHydrationWarning>
      <body className="flex min-h-dvh flex-col">
        <Providers language={language} initialUser={session?.user ?? null}>
          <Suspense fallback={null}>
            <RouteProgress />
          </Suspense>
          <Navbar initialCartCount={cartCount} />
          <main id="main-content" className="flex-1">
            {children}
          </main>
          <Footer
            labels={{
              aboutTitle: t('footer.aboutTitle'),
              aboutDesc: t('footer.aboutDesc'),
              shopTitle: t('footer.shopTitle'),
              helpTitle: t('footer.helpTitle'),
              contactTitle: t('footer.contactTitle'),
              rights: t('footer.rights'),
              terms: t('footer.terms'),
              privacy: t('footer.privacy'),
              shippingPolicy: t('footer.shippingPolicy'),
              returnPolicy: t('footer.returnPolicy'),
              faq: t('footer.faq'),
              hours: t('footer.hours'),
              address: t('footer.address'),
              whatsapp: t('footer.whatsapp'),
              home: t('nav.home'),
              products: t('nav.products'),
              promos: t('nav.promos'),
              orders: t('nav.orders'),
              cart: t('nav.cart'),
              profile: t('nav.profile'),
              addresses: t('nav.addresses'),
            }}
          />
          <LoginGate />
        </Providers>
      </body>
    </html>
  );
}

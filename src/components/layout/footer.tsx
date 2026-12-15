import { HardHat, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import Link from 'next/link';

import { storeConfig } from '@/config/store-config';

interface FooterProps {
  labels: {
    aboutTitle: string;
    aboutDesc: string;
    shopTitle: string;
    helpTitle: string;
    contactTitle: string;
    rights: string;
    terms: string;
    privacy: string;
    shippingPolicy: string;
    returnPolicy: string;
    faq: string;
    hours: string;
    address: string;
    whatsapp: string;
    products: string;
    promos: string;
    orders: string;
    cart: string;
    profile: string;
    addresses: string;
    home: string;
  };
}

export function Footer({ labels }: FooterProps) {
  const year = new Date().getFullYear();

  return (
    <footer className="mt-16 border-t border-border bg-card">
      <div className="container grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <Link href="/" className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-md bg-primary text-primary-foreground">
              <HardHat className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="text-base font-semibold tracking-tight">{storeConfig.name}</span>
          </Link>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{labels.aboutDesc}</p>
          <p className="mt-4 text-xs text-muted-foreground">
            {storeConfig.legalName}
            {storeConfig.email ? ` · ${storeConfig.email}` : null}
          </p>
        </div>

        <div>
          <h2 className="text-sm font-semibold">{labels.shopTitle}</h2>
          <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
            <li>
              <Link href="/products" className="hover:text-foreground">
                {labels.products}
              </Link>
            </li>
            <li>
              <Link href="/promos" className="hover:text-foreground">
                {labels.promos}
              </Link>
            </li>
            <li>
              <Link href="/cart" className="hover:text-foreground">
                {labels.cart}
              </Link>
            </li>
            <li>
              <Link href="/orders" className="hover:text-foreground">
                {labels.orders}
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h2 className="text-sm font-semibold">{labels.helpTitle}</h2>
          <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
            <li>
              <Link href="/faq" className="hover:text-foreground">
                {labels.faq}
              </Link>
            </li>
            <li>
              <Link href="/terms" className="hover:text-foreground">
                {labels.terms}
              </Link>
            </li>
            <li>
              <Link href="/privacy" className="hover:text-foreground">
                {labels.privacy}
              </Link>
            </li>
            <li>
              <Link href="/shipping" className="hover:text-foreground">
                {labels.shippingPolicy}
              </Link>
            </li>
            <li>
              <Link href="/returns" className="hover:text-foreground">
                {labels.returnPolicy}
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h2 className="text-sm font-semibold">{labels.contactTitle}</h2>
          <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
            <li className="flex gap-2">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <a
                href={storeConfig.mapsUrl}
                className="hover:text-foreground"
                target="_blank"
                rel="noopener noreferrer"
              >
                {storeConfig.address}
              </a>
            </li>
            <li>
              <a
                href={`https://wa.me/${storeConfig.whatsapp}`}
                className="flex items-center gap-2 hover:text-foreground"
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                {labels.whatsapp} {storeConfig.whatsappDisplay}
              </a>
            </li>
            <li>
              <a
                href={`tel:${storeConfig.phone}`}
                className="flex items-center gap-2 hover:text-foreground"
              >
                <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
                {storeConfig.phone}
              </a>
            </li>
            {storeConfig.email ? (
              <li>
                <a
                  href={`mailto:${storeConfig.email}`}
                  className="flex items-center gap-2 hover:text-foreground"
                >
                  <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {storeConfig.email}
                </a>
              </li>
            ) : null}
            <li className="text-xs">
              {labels.hours}: {storeConfig.openingHours}
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-border">
        <div className="container flex flex-col items-center justify-between gap-2 py-5 text-xs text-muted-foreground sm:flex-row">
          <p>
            © {year} {storeConfig.legalName}. {labels.rights}
          </p>
          <div className="flex gap-4">
            <Link href="/terms" className="hover:text-foreground">
              {labels.terms}
            </Link>
            <Link href="/privacy" className="hover:text-foreground">
              {labels.privacy}
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}

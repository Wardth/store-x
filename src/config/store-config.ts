/**
 * Public store configuration.
 * Only NON-SECRET values belong here. Secrets live in `.env.local`.
 */
export const storeConfig = {
  /** Display name used across the UI, metadata and notifications. */
  name: 'UD. SINAR DEBORA',
  legalName: 'UD. SINAR DEBORA',
  /** Short slug for internal identifiers (webhook payloads, client headers). */
  slug: 'sinar-debora',
  taglineKey: 'home.heroSubtitle',
  /** Canonical WhatsApp number in 628xxx form for wa.me links. */
  whatsapp: '628126265239',
  /** Phone number as shown to buyers. */
  phone: '08126265239',
  whatsappDisplay: '08126265239',
  /** Optional — leave empty to hide the email row in the footer. */
  email: '',
  address:
    'Jl. Sisingamangaraja No.25, Pancuran Gerobak, Sibolga Kota, Kota Sibolga, Sumatera Utara 22513',
  mapsUrl:
    'https://maps.google.com/?q=Jl.+Sisingamangaraja+No.25%2C+Pancuran+Gerobak%2C+Sibolga+Kota%2C+Kota+Sibolga%2C+Sumatera+Utara+22513',
  openingHours: 'Senin - Sabtu, 07.00 - 18.00 WIB',
  socials: {
    instagram: 'https://instagram.com/',
    facebook: 'https://facebook.com/',
  },
  currency: 'IDR',
  currencyLocale: 'id-ID',
  /** IANA timezone used for delivery time slot availability. */
  timezone: 'Asia/Jakarta',
  /**
   * Global free-shipping threshold. Per-vehicle rates live in the
   * `shipping_vehicles` table and are managed from `/admin/shipping`.
   * `flatFee` is retained as a legacy fallback for older demo clients.
   */
  shipping: {
    flatFee: 50000,
    freeShippingMin: 5000000,
  },
  pagination: {
    catalogPageSize: 12,
    ordersPageSize: 10,
  },
  /** Buyer session + login modal behaviour. */
  session: {
    ttlMinutes: 90,
    /** Delay before the login dialog auto-opens for anonymous buyers. */
    loginModalDelayMs: 2000,
    heartbeatIntervalMs: 10 * 60 * 1000,
  },
  otp: {
    length: 6,
    ttlSeconds: 300,
    resendCooldownSeconds: 60,
    maxAttempts: 5,
    maxRequestsPerHour: 5,
  },
  /** Manual bank transfer fallback when Midtrans is not configured. */
  bankAccounts: [
    {
      bank: 'BCA',
      accountNumber: '0000000000',
      accountName: 'UD. SINAR DEBORA',
    },
  ],
  features: {
    promo: true,
    wishlist: false,
    reviews: false,
    ownerDashboard: false,
  },
} as const;

export type StoreConfig = typeof storeConfig;

/**
 * Public store configuration.
 * Only NON-SECRET values belong here. Secrets live in `.env.local`.
 */
export const storeConfig = {
  name: 'Bangun Jaya',
  legalName: 'CV Bangun Jaya Material',
  taglineKey: 'home.heroSubtitle',
  whatsapp: '6281200000000',
  whatsappDisplay: '+62 812-0000-0000',
  email: 'halo@bangunjaya.co.id',
  address: 'Jl. Raya Konstruksi No. 88, Kel. Sukamaju, Kec. Cilandak, Jakarta Selatan 12430',
  mapsUrl: 'https://maps.google.com/?q=Jl.+Raya+Konstruksi+No.+88+Jakarta',
  openingHours: 'Senin - Sabtu, 07.00 - 18.00 WIB',
  socials: {
    instagram: 'https://instagram.com/',
    facebook: 'https://facebook.com/',
  },
  currency: 'IDR',
  currencyLocale: 'id-ID',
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
      accountName: 'CV Bangun Jaya Material',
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

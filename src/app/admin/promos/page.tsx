import type { Metadata } from 'next';

import { AdminPromoManager } from '@/components/admin/promo-manager';
import { isOwner } from '@/lib/admin';
import { getRequestLanguage } from '@/lib/language';
import { getSession } from '@/lib/session';
import { listAdminPromos } from '@/services/admin.service';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Voucher',
  robots: { index: false, follow: false },
};

export default async function AdminPromosPage() {
  const session = await getSession();
  // The layout renders the login/permission gate; never fetch data for guests.
  if (!session || !isOwner(session.user)) return null;

  const language = getRequestLanguage();
  const promos = await listAdminPromos();

  return <AdminPromoManager initialPromos={promos} language={language} />;
}

import type { Metadata } from 'next';

import { AdminProductManager } from '@/components/admin/product-manager';
import { getRequestLanguage } from '@/lib/language';
import { isOwner } from '@/lib/admin';
import { getSession } from '@/lib/session';
import { listAdminProducts } from '@/services/admin.service';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Stok & Harga',
  robots: { index: false, follow: false },
};

export default async function AdminProductsPage() {
  const session = await getSession();
  // The layout renders the login/permission gate; never fetch data for guests.
  if (!session || !isOwner(session.user)) return null;

  const language = getRequestLanguage();
  const products = await listAdminProducts();

  return <AdminProductManager initialProducts={products} language={language} />;
}

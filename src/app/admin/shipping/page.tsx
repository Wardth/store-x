import type { Metadata } from 'next';

import { AdminDeliveryManager } from '@/components/admin/delivery-manager';
import { AdminShippingVehicleManager } from '@/components/admin/shipping-vehicle-manager';
import { isOwner } from '@/lib/admin';
import { getRequestLanguage } from '@/lib/language';
import { getSession } from '@/lib/session';
import {
  listAdminDeliveryTimeSlots,
  listAdminShippingVehicles,
} from '@/services/admin.service';
import { getDeliverySettings } from '@/services/shipping.service';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Kendaraan Pengiriman',
  robots: { index: false, follow: false },
};

export default async function AdminShippingPage() {
  const session = await getSession();
  // The layout renders the login/permission gate; never fetch data for guests.
  if (!session || !isOwner(session.user)) return null;

  const language = getRequestLanguage();
  const [vehicles, deliverySettings, deliverySlots] = await Promise.all([
    listAdminShippingVehicles(),
    getDeliverySettings(),
    listAdminDeliveryTimeSlots(),
  ]);

  return (
    <div className="space-y-8">
      <AdminDeliveryManager
        initialEnabled={deliverySettings.is_enabled}
        initialSlots={deliverySlots}
      />
      <AdminShippingVehicleManager initialVehicles={vehicles} language={language} />
    </div>
  );
}

'use client';

import StatusNotice from '@/Components/StatusNotice';
import useAuthz from '@/hooks/useAuthz';
import ChoppingStockForm from '../ChoppingStockForm';

export default function SecondChopPage() {
  const { can } = useAuthz();
  if (!can(['production:create', 'inventory:read', 'items:read', 'warehouses:read'])) {
    return <StatusNotice>Second chopping requires access to production, stock, items and warehouses.</StatusNotice>;
  }
  return <ChoppingStockForm />;
}

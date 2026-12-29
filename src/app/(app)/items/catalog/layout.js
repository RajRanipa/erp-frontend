'use client';

import StatusNotice from '@/Components/StatusNotice';
import useAuthz from '@/hooks/useAuthz';

export default function ItemCatalogLayout({ children }) {
  const { isOwner } = useAuthz();
  return isOwner ? children : <StatusNotice>Item Master is available to the company owner.</StatusNotice>;
}

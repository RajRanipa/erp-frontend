'use client';

import DisplayBar from '@/Components/layout/DisplayBar';
import DisplayMain from '@/Components/layout/DisplayMain';
import NavLink from '@/Components/NavLink';
import useAuthz from '@/hooks/useAuthz';

export default function InventoryLayout({ children }) {
  const { can } = useAuthz();
  return (
    <>
      <DisplayBar title="Inventory" href="/inventory">
        <div className="flex gap-2 items-center justify-between w-full">
          <div className="flex gap-4">
            <NavLink href="/inventory/control">Inventory Control</NavLink>
            {can('inventory:read') && <NavLink href="/inventory/movements">Stock Movements</NavLink>}
            <NavLink href="/inventory/operations">Operations</NavLink>
            <NavLink href="/inventory/serials">Serial Registry</NavLink>
            {can('dispatch:manage') && <NavLink href="/inventory/dispatch">Dispatch</NavLink>}
          </div>
        </div>
      </DisplayBar>

      <DisplayMain>{children ?? 'Inventory'}</DisplayMain>
    </>
  );
}

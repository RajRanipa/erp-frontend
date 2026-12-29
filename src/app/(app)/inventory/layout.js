'use client';

import DisplayBar from '@/Components/layout/DisplayBar';
import DisplayMain from '@/Components/layout/DisplayMain';
import NavLink from '@/Components/NavLink';
import useAuthz from '@/hooks/useAuthz';
import { inventoryOperations } from '@/utils/inventoryOperations.mjs';

export default function InventoryLayout({ children }) {
  const { can } = useAuthz();
  const canReadInventory = can('inventory:read');
  const hasOperations = inventoryOperations(can).tabs.length > 0;
  return (
    <>
      <DisplayBar title="Inventory" href={canReadInventory ? '/inventory' : hasOperations ? '/inventory/operations' : '/inventory/dispatch'}>
        <div className="flex gap-2 items-center justify-between w-full">
          <div className="flex gap-4">
            {canReadInventory && <NavLink href="/inventory/control">Inventory Control</NavLink>}
            {canReadInventory && <NavLink href="/inventory/movements">Stock Movements</NavLink>}
            {hasOperations && <NavLink href="/inventory/operations">Operations</NavLink>}
            {canReadInventory && <NavLink href="/inventory/serials">Serial Registry</NavLink>}
            {can('dispatch:manage') && <NavLink href="/inventory/dispatch">Dispatch</NavLink>}
          </div>
        </div>
      </DisplayBar>

      <DisplayMain>{children ?? 'Inventory'}</DisplayMain>
    </>
  );
}

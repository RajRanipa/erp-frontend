'use client';

import DisplayBar from '@/Components/layout/DisplayBar';
import DisplayMain from '@/Components/layout/DisplayMain';
import NavLink from '@/Components/NavLink';
import useAuthz from '@/hooks/useAuthz';
import { boardPlanReads, boardWorkReads } from '@/utils/boardPermissions.mjs';

export default function ManufacturingLayout({ children }) {
  const { can } = useAuthz();

  return (
    <>
      <DisplayBar title="Manufacturing" href="/manufacturing">
        <nav className="flex flex-wrap items-center gap-x-4 gap-y-2 whitespace-nowrap" aria-label="Manufacturing sections">
          {can('campaigns:read') ? <NavLink href="/manufacturing/campaigns" matchPrefix>Campaigns</NavLink> : null}
          {can('production:read') ? <NavLink href="/manufacturing/mixing-batches" matchPrefix>Mixing Batches</NavLink> : null}
          {can('production:create') ? <NavLink href="/manufacturing/chopping" matchPrefix>Chopping</NavLink> : null}
          {can('production:read') || boardPlanReads.some(can) ? <NavLink href="/manufacturing/orders" matchPrefix>Production Orders</NavLink> : null}
          {can('production:read') || boardWorkReads.some(can) ? <NavLink href="/manufacturing/work" matchPrefix>Production Work</NavLink> : null}
        </nav>
        <div>
          {can('campaigns:create') ? (
            <NavLink href="/manufacturing/campaigns/create" type="button">
              Start Campaign
            </NavLink>
          ) : null}
        </div>
      </DisplayBar>
      <DisplayMain>{children}</DisplayMain>
    </>
  );
}

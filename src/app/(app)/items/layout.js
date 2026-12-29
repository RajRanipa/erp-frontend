'use client';

import DisplayBar from '@/Components/layout/DisplayBar';
import DisplayMain from '@/Components/layout/DisplayMain';
import NavLink from '@/Components/NavLink';
import useAuthz from '@/hooks/useAuthz';
import { addIcon } from '@/utils/SVG';

export default function ItemsLayout({ children }) {
  const { can, isOwner } = useAuthz();

  return (
    <>
      <DisplayBar title="Items" href={isOwner ? '/items' : '/items/boms'}>
        <nav className="flex gap-4" aria-label="Item categories">
          {isOwner && <NavLink href="/items/catalog" matchPrefix>Item Master</NavLink>}
          {can('bom:read') && <NavLink href="/items/boms" matchPrefix>BOMs</NavLink>}
        </nav>

        <div className="flex gap-2">
          {isOwner && (
            <NavLink href="/items/catalog/create" type="button">
              <span className="flex items-center gap-2">
                {addIcon()} Create Item
              </span>
            </NavLink>
          )}
        </div>
      </DisplayBar>

      <DisplayMain>{children}</DisplayMain>
    </>
  );
}

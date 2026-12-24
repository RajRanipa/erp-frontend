'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import Loading from '@/Components/Loading';
import StatusNotice from '@/Components/StatusNotice';
import ItemBoms from '@/Components/Items/ItemBoms';
import ItemPackingOptions from '@/Components/Items/ItemPackingOptions';
import { ItemSpecifications } from '@/Components/inputs/ItemSelectInput';
import useAuthz from '@/hooks/useAuthz';
import ItemMasterForm from '../components/ItemMasterForm';
import ItemDeletionPanel from '../components/ItemDeletionPanel';
import { apiErrorMessage, itemMasterApi } from '../itemMasterApi';

export default function ItemMasterDetailPage({ params, searchParams }) {
  const { id } = use(params);
  const { view = 'details' } = use(searchParams);
  const { can } = useAuthz();
  const [context, setContext] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    setError('');
    itemMasterApi.editContext(id)
      .then(data => { if (current) setContext(data); })
      .catch(err => { if (current) setError(apiErrorMessage(err, 'Unable to load item')); });
    return () => { current = false; };
  }, [id, view]);

  if (error) return <StatusNotice severity="error">{error}</StatusNotice>;
  const item = context?.item;
  if (!item || String(item._id) !== id) return <Loading variant="skeleton" className="h-40" />;
  const tabs = [{ key: 'details', label: 'Item details' }];
  if (item.capabilities?.manufacturable && can('production:read')) {
    tabs.push({ key: 'bom', label: 'Bill of materials' });
  }
  if (item.capabilities?.inventory && item.capabilities?.manufacturable
    && (item.itemClassId?.code === 'FINISHED_GOOD' || item.familyId?.code === 'MODULE_STRIP')) {
    tabs.push({ key: 'packing', label: 'Packing options' });
  }
  const active = tabs.some(tab => tab.key === view) ? view : 'details';

  return (
    <div className="space-y-4">
      {tabs.length > 1 && <nav className="flex flex-wrap gap-4 border-b border-color-100 mb-3" aria-label="Item setup">
        {tabs.map(tab => (
          <Link key={tab.key} href={tab.key === 'details' ? `/items/catalog/${id}` : `/items/catalog/${id}?view=${tab.key}`}
            aria-current={tab.key === active ? 'page' : undefined}
            className={`border-b-2 pb-2 text-sm font-medium ${tab.key === active ? 'border-action text-action' : 'border-transparent text-secondary-text hover:text-primary-text'}`}>
            {tab.label}
          </Link>
        ))}
      </nav>}
      {active !== 'details' && <div>
        <div className="font-semibold">{item.name} · {item.sku}</div>
        <ItemSpecifications item={item} />
      </div>}
      {active === 'details' && <div className="flex flex-col gap-3">
        <ItemMasterForm itemId={id} initialContext={context} ItemLifecycleHTML />
        <ItemDeletionPanel item={item} />
      </div>}
      {active === 'bom' && <ItemBoms key={id} item={item} />}
      {active === 'packing' && <ItemPackingOptions key={id} item={item} />}
    </div>
  );
}

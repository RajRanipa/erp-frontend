'use client';

import { formatDisplayName } from '@/utils/displayName.mjs';
import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import NavLink from '@/Components/NavLink';
import ProductionStatus from '@/Components/ProductionStatus';
import Table from '@/Components/layout/Table';
import { Toast } from '@/Components/toast';
import { axiosInstance } from '@/lib/axiosInstance';
import useAuthz from '@/hooks/useAuthz';
import { boardStages } from '@/utils/boardPermissions.mjs';

export default function ProductionOrdersPage() {
  const { can } = useAuthz();
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState('');
  const [selectedView, setView] = useState('');
  const views = [
    ...(can('production:read') ? [{ value: 'all', label: 'Production orders' }] : []),
    ...(can('board:plans:read') ? [{ value: 'board', label: 'Board plans' }] : []),
    ...boardStages.filter(([, , grant]) => can(grant)).map(([value, label]) => ({ value, label })),
  ];
  const view = views.some(option => option.value === selectedView) ? selectedView : views[0]?.value;
  const stage = view && !['all', 'board'].includes(view) ? view : undefined;
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    if (!view) return;
    setLoading(true);
    try {
      const response = await axiosInstance.get('/api/manufacturing/orders', {
        params: { status: status || undefined, view: 'summary',
          outputFamilyCode: view === 'all' ? undefined : 'BOARD', boardStage: stage },
      });
      setRows(response.data || []);
    } catch (error) {
      Toast.error(error?.response?.data?.message || 'Unable to load Production Orders');
    } finally {
      setLoading(false);
    }
  }, [status, view, stage]);
  useEffect(() => { load(); }, [load]);

  const columns = useMemo(() => [
    {
      key: 'orderNo',
      header: 'Order',
      render: row => (
        <Link className="text-blue-500 hover:underline" href={`/manufacturing/orders/${row._id}${stage ? `?boardStage=${stage}` : ''}`}>
          {row.orderNo}
        </Link>
      ),
    },
    {
      key: 'item',
      header: 'Output Item',
      render: row => `${row.outputItemId?.sku || ''} · ${formatDisplayName(row.outputItemId?.name)}`,
    },
    {
      key: 'plannedQuantity',
      header: 'Planned',
      align: 'right',
      render: row => `${row.plannedQuantity} ${row.outputUom}`,
    },
    {
      key: 'actualOutputQuantity',
      header: 'Actual',
      align: 'right',
      render: row => `${row.actualOutputQuantity} ${row.outputUom}`,
    },
    {
      key: 'status',
      header: 'Status',
      render: row => <ProductionStatus status={row.status} />,
    },
    {
      key: 'warehouse',
      header: 'Output Warehouse',
      render: row => row.outputWarehouseId?.name || '—',
    },
  ], [stage]);

  if (!view) return <p>Production order access is required.</p>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Production Orders</h1>
          <p className="mt-1 text-sm text-secondary-text">
            Follow Board production and Module material issues. New Board orders start in Sales Orders.
          </p>
        </div>
        {can('production:create') && (
          <NavLink href="/manufacturing/orders/create" type="button">
            New Module Order
          </NavLink>
        )}
      </div>
      <div className="flex flex-wrap gap-3">
        <AdaptiveSelectInput label="Work queue" name="workQueue" value={view} options={views}
          parent_className="max-w-xs" onChange={event => { setView(event.target.value); setStatus(''); }} />
        {!stage && (
        <AdaptiveSelectInput
          label="Status"
          name="orderStatus"
          placeholder="All statuses"
          value={status}
          onChange={event => setStatus(event.target.value)}
          options={['DRAFT', 'RELEASED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']
            .map(value => ({ value, label: value.replaceAll('_', ' ') }))}
          parent_className="max-w-xs"
        />
        )}
      </div>
      <Table
        columns={columns}
        data={rows}
        rowKey={row => row._id}
        loading={loading}
        pageSize={25}
        emptyMessage="No Production Orders found."
      />
    </div>
  );
}

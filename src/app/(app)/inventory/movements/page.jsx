'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import SelectInput from '@/Components/inputs/SelectInput';
import Table from '@/Components/layout/Table';
import Loading from '@/Components/Loading';
import useAuthz from '@/hooks/useAuthz';
import { axiosInstance, getApiErrorMessage } from '@/lib/axiosInstance';
import { formatDisplayName } from '@/utils/displayName.mjs';

const pageSize = 30;
const movementTypes = [
  { value: 'ALL', label: 'All movements' },
  { value: 'RECEIPT', label: 'Receipts' },
  { value: 'ISSUE', label: 'Issues' },
  { value: 'TRANSFER', label: 'Transfers' },
  { value: 'CONVERSION', label: 'Conversions' },
  { value: 'ADJUSTMENT', label: 'Adjustments' },
  { value: 'QUALITY_CHANGE', label: 'Quality changes' },
];
const quantity = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 6 });
const istDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const words = value => formatDisplayName(String(value || '').toLowerCase().replaceAll('_', ' '));

function MovementDetails({ movement, expanded }) {
  return <details open={expanded || undefined} className="space-y-2">
    <summary className="cursor-pointer text-action">{movement.entries?.length || 0} stock lines</summary>
    {movement.note ? <p className="whitespace-pre-wrap break-words text-sm text-secondary-text">{movement.note}</p> : null}
    <ul className="space-y-2">
      {movement.entries?.map((line, index) => <li key={index} className="rounded-md border border-color-100 px-2 py-1 text-sm">
        <p className="font-medium">{formatDisplayName(line.itemId?.name) || line.itemId?.sku || 'Item unavailable'}</p>
        <p>{line.direction === 'IN' ? 'In' : 'Out'} · {quantity.format(line.quantity)} {line.baseUom}
          {line.catchQuantity != null && line.catchUom ? ` · ${quantity.format(line.catchQuantity)} ${line.catchUom}` : ''}</p>
        <p className="text-xs text-secondary-text">
          {[line.itemId?.sku, line.warehouseId?.name, line.lotNo].filter(Boolean).join(' · ')}
        </p>
      </li>)}
    </ul>
  </details>;
}

function Movements() {
  const { can } = useAuthz();
  const allowed = can('inventory:read');
  const transactionId = useSearchParams().get('transactionId') || '';
  const [type, setType] = useState('ALL');
  const [request, setRequest] = useState({ cursor: null, retry: 0 });
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [hasMore, setHasMore] = useState(false);

  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    const cursor = transactionId ? null : request.cursor;
    setLoading(true);
    setError('');
    axiosInstance.get('/api/inventory/transactions', {
      params: {
        type: transactionId || type === 'ALL' ? undefined : type,
        transactionId: transactionId || undefined,
        limit: transactionId ? 1 : pageSize,
        before: cursor?.effectiveAt,
        beforeId: cursor?._id,
      },
      signal: controller.signal,
      skipGlobalLoading: true,
    }).then(({ data }) => {
      if (controller.signal.aborted) return;
      setRows(current => cursor ? [...current, ...data] : data);
      setHasMore(!transactionId && data.length === pageSize);
    }).catch(cause => {
      if (!controller.signal.aborted) setError(getApiErrorMessage(cause, 'Unable to load stock movements.'));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [allowed, request, transactionId, type]);

  if (!allowed) return null;
  const columns = [
    { key: 'transactionNo', header: 'Movement', render: row => (
      <>
        <p className="font-medium">{row.transactionNo}</p>
        <p className="text-xs text-secondary-text">{[words(row.type), words(row.referenceType)].filter(Boolean).join(' · ')}</p>
      </>
    ) },
    { key: 'effectiveAt', header: 'Date (IST)', render: row => row.effectiveAt ? istDate.format(new Date(row.effectiveAt)) : '—' },
    { key: 'entries', header: 'Stock changes', render: row => <MovementDetails movement={row} expanded={Boolean(transactionId)} /> },
  ];

  return <section className="space-y-4">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <h1 className="text-xl font-semibold">Stock Movements</h1>
      {transactionId ? <Link className="btn-border" href="/inventory/movements">All movements</Link> : (
        <SelectInput label="Movement type" name="movementType" value={type} options={movementTypes}
          onChange={event => {
            setType(event.target.value || 'ALL');
            setRequest({ cursor: null, retry: 0 });
            setRows([]);
          }} parent_className="mb-0 max-w-56" />
      )}
    </header>
    {error ? <div className="flex flex-wrap items-center gap-2 text-sm">
      <p role="alert" className="text-error">{error}</p>
      <button className="btn-border" type="button" onClick={() => setRequest(current => ({ ...current, retry: current.retry + 1 }))}>Retry</button>
    </div> : null}
    <Table columns={columns} data={rows} rowKey={row => row._id} pagination={false} sortable={false}
      loading={loading && !rows.length} emptyMessage={transactionId ? 'Stock movement not found.' : 'No matching stock movements.'} />
    {hasMore && rows.length ? (
      <button className="btn-border" type="button" disabled={loading || Boolean(error)}
        onClick={() => setRequest({ cursor: rows.at(-1), retry: 0 })}>{loading ? 'Loading…' : 'Load older movements'}</button>
    ) : null}
  </section>;
}

export default function StockMovementsPage() {
  return <Suspense fallback={<Loading variant="skeleton" className="h-32" />}><Movements /></Suspense>;
}

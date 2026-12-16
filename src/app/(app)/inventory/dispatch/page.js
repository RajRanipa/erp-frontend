'use client';

import { useState } from 'react';
import Link from 'next/link';
import useAuthz from '@/hooks/useAuthz';
import { actionClass, dispatchPath, DispatchStatus, LoadProgress, ordersEndpoint, panelClass, requiredScans, useDispatchData } from './dispatch-ui';

export default function OfficeDispatch() {
  const { can } = useAuthz();
  const allowed = can('dispatch:manage');
  const { data, error, refresh } = useDispatchData(`${ordersEndpoint}?view=summary`, allowed, true);
  const [status, setStatus] = useState('');
  const orders = (data || []).filter(order => !status || order.status === status);

  if (!allowed) return <p className="p-4">Dispatch management access is required.</p>;

  return <div className="space-y-5 flex flex-col gap-3">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Dispatch orders</h1>
        <p className="mt-1 text-sm text-secondary-text">Assign truck loads and track loading and stock issue.</p>
      </div>
      <Link href={`${dispatchPath}/create`} className="inline-flex min-h-10 items-center justify-center rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800">Create dispatch order</Link>
    </header>
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-current/15 pb-3">
      <label className="flex flex-wrap items-center gap-2 text-sm">
        Status
        <select className="min-h-10 rounded-lg border border-current/20 bg-transparent px-2" value={status} onChange={event => setStatus(event.target.value)}>
          <option value="">All statuses</option><option value="ASSIGNED">Assigned</option><option value="COMPLETED">Completed</option><option value="CANCELLED">Cancelled</option>
        </select>
      </label>
      <button type="button" className={actionClass} onClick={refresh}>Refresh</button>
    </div>
    {error && <p role="alert" className="text-red-500">{error}</p>}
    {!data && !error && <p role="status" className={panelClass}>Loading dispatch orders…</p>}
    {data && !orders.length && <p className={panelClass}>{status ? 'No recent orders match this status.' : 'No dispatch orders yet.'}</p>}
    {orders.length > 0 && <ul className="space-y-3 flex flex-col gap-3">
      {orders.map(order => <li key={order._id}>
        <Link href={`${dispatchPath}/${order._id}`} className={`${panelClass} grid items-center gap-4 transition hover:bg-current/5 focus-visible:outline-2 sm:grid-cols-[1fr_minmax(12rem,1fr)_auto]`}>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="break-words font-semibold">{order.reference}</h2><DispatchStatus status={order.status} />
            </div>
            <p className="text-sm text-secondary-text">{order.vehicleNo} · {(order.lines || []).length} {(order.lines || []).length === 1 ? 'product' : 'products'}</p>
          </div>
          {requiredScans(order) > 0 ? (
            <LoadProgress scanned={order.scanCount ?? (order.status === 'COMPLETED' ? requiredScans(order) : null)} total={requiredScans(order)} label={`Loading progress for ${order.reference}`} />
          ) : <p className="text-sm text-secondary-text">{order.status === 'COMPLETED' ? 'Quantity issued' : order.status === 'ASSIGNED' ? 'Load by quantity' : ''}</p>}
          <span className="hidden text-lg text-secondary-text sm:inline" aria-hidden="true">›</span>
        </Link>
      </li>)}
    </ul>}
    {data?.length > 0 && <p className="text-xs text-secondary-text">Up to 100 recent orders. Progress refreshes every 15 seconds while this page is visible.</p>}
  </div>;
}

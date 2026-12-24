'use client';

import { formatDisplayName } from '@/utils/displayName.mjs';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import useAuthz from '@/hooks/useAuthz';
import { apiClient, getApiErrorMessage } from '@/lib/axiosInstance';
import { actionClass, DispatchBack, DispatchStatus, LoadProgress, needsScan, ordersEndpoint, panelClass, requiredScans, useDispatchData } from '../dispatch-ui';

function Attribute({ label, children }) {
  return <div className="flex flex-wrap items-baseline gap-x-2">
    <dt className="text-secondary-text">{label}:</dt><dd className="font-medium">{children || 'Not recorded'}</dd>
  </div>;
}

const lineKey = row => [row.itemId, row.packingOptionId].join('/');

function ProductCard({ line, scans, status }) {
  const product = line.product || {};
  const attrs = new Map((product.attributes || []).map(row => [row.code, row]));
  const raw = code => attrs.get(code)?.normalizedValue ?? attrs.get(code)?.valueNumber;
  const display = (code, unit) => attrs.get(code)?.displayValue || (raw(code) != null ? `${raw(code)} ${attrs.get(code).unit || unit}` : '');
  const dimensions = ['length', 'width', 'thickness'].map(raw);
  const temperature = Number(raw('classification_temperature'));
  const tempColor = temperature === 1425 ? 'bg-red-500/15 text-red-700 dark:text-red-300' : temperature === 1260 ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300' : 'bg-current/10';
  const tempDisplay = display('classification_temperature', '°C');
  const packing = line.packingLabels?.length ? line.packingLabels.join(' · ') : Array.isArray(line.packingLabels) && status === 'ASSIGNED' ? 'No matching stock' : 'Not recorded';
  const name = formatDisplayName(line.name || product.name) || 'Item';
  const completed = status === 'COMPLETED';
  const scannedItem = needsScan(line);
  return <article className={`${panelClass} min-w-0 space-y-4`}>
    <h3 className="break-words text-lg font-semibold">{name}</h3>
    <dl className="space-y-1.5 text-sm">
      <Attribute label="Temperature">{tempDisplay && <span className={`rounded-full px-2 py-0.5 ${tempColor}`}>{tempDisplay}</span>}</Attribute>
      <Attribute label="Density">{display('density', 'kg/m³')}</Attribute>
      <Attribute label="Size">{dimensions.every(value => value != null && value !== '') ? `${dimensions.join(' × ')} ${attrs.get('length').unit || 'mm'}` : ''}</Attribute>
      {line.packingLabel && <Attribute label="Ordered packing">{line.packingLabel} · {line.unitsPerPack} {line.baseUom} per pack</Attribute>}
      {!line.packingOptionId && <Attribute label={completed ? 'Packing loaded' : 'Available packing'}>{packing}</Attribute>}
      {line.pickPacks?.length > 0 && <Attribute label={completed ? 'Lots issued' : 'Packs to load'}><ul>{line.pickPacks.map(pack =>
        <li key={pack.lotNo}>{pack.lotNo} · {pack.quantity} {line.baseUom}</li>)}</ul></Attribute>}
      {line.pickPacks?.length === 0 && status === 'ASSIGNED' && <Attribute label="Packs to load">No whole packs match this quantity in the warehouse.</Attribute>}
      {line.lotNo && <Attribute label="Requested lot">{line.lotNo}</Attribute>}
    </dl>
    <div className="space-y-2 border-t border-current/15 pt-3">
      <p className="text-sm font-medium">{completed ? 'Issued' : 'To load'} {line.quantity} {line.baseUom || product.baseUom || 'units'}
        {scannedItem && status === 'ASSIGNED' && <span className="ml-2 text-secondary-text">· {Math.max(0, line.quantity - scans.length)} left to scan</span>}
      </p>
      {scannedItem ? <LoadProgress scanned={scans.length} total={line.quantity} label={`Loading progress for ${name}`} />
        : status === 'ASSIGNED' && <p className="text-sm text-secondary-text">Confirm the loaded quantity in the app.</p>}
    </div>
    {(line.sku || product.sku) && <p className="break-words text-xs text-secondary-text">SKU: {line.sku || product.sku}</p>}
    {scans.length > 0 && <details className="border-t border-current/15 pt-2 text-sm">
      <summary className="cursor-pointer font-medium">{completed ? 'Loaded' : 'Scanned'} serials ({scans.length})</summary>
      <ul className="mt-2 grid gap-y-1 sm:grid-cols-2">{scans.map(scan => <li className="font-mono text-xs" key={scan.serialNo}>{scan.serialNo}</li>)}</ul>
    </details>}
  </article>;
}

export default function DispatchOrderDetail() {
  const { id } = useParams();
  const { can } = useAuthz();
  const allowed = can('dispatch:manage');
  const path = id ? `${ordersEndpoint}/${encodeURIComponent(id)}` : null;
  const { data: order, error, refresh } = useDispatchData(path, allowed, true);
  const [cancelled, setCancelled] = useState(null);
  const [cancelError, setCancelError] = useState('');
  const [cancelling, setCancelling] = useState(false);
  if (!allowed) return <p className="p-4">Dispatch management access is required.</p>;

  const status = cancelled === id ? 'CANCELLED' : order?.status;
  const scanTotal = order ? requiredScans(order) : 0;
  const scansComplete = (order?.scans?.length || 0) >= scanTotal;
  const scansByLine = new Map();
  for (const scan of order?.scans || []) {
    const key = lineKey(scan);
    if (!scansByLine.has(key)) scansByLine.set(key, []);
    scansByLine.get(key).push(scan);
  }
  async function cancel() {
    if (cancelling || !window.confirm('Cancel this dispatch order? It will no longer accept scans.')) return;
    setCancelling(true);
    setCancelError('');
    try {
      await apiClient.post(`${path}/cancel`, {});
      setCancelled(id);
      refresh();
    } catch (cause) { setCancelError(getApiErrorMessage(cause)); }
    finally { setCancelling(false); }
  }

  return <div className="space-y-5 flex flex-col gap-3">
    <div className="flex flex-wrap justify-between gap-3"><DispatchBack /><button type="button" className={actionClass} onClick={refresh}>Refresh</button></div>
    {error && <p role="alert" className="text-red-500">{error}</p>}
    {!order && !error && <p role="status" className={panelClass}>Loading order…</p>}
    {order && <>
      <header className={`${panelClass} space-y-3`}>
        <div className="flex flex-wrap items-center gap-3"><h1 className="break-words text-2xl font-semibold">{order.reference}</h1><DispatchStatus status={status} /></div>
        <p className="font-medium">Vehicle {order.vehicleNo}</p>
        {order.salesOrderId && can('salesorders:manage') && <Link className={actionClass} href={`/sales-orders/${order.salesOrderId}`}>View source sales order</Link>}
        {order.notes && <p className="whitespace-pre-wrap break-words text-sm text-secondary-text">{order.notes}</p>}
        {scanTotal > 0 && <div className="max-w-lg"><LoadProgress scanned={order.scans?.length || 0} total={scanTotal} label="Truck loading progress" /></div>}
        {status === 'ASSIGNED' && order.conflictingSerials?.length > 0
          ? <p role="alert" className="text-sm text-red-600 dark:text-red-400">Conflicting labels: {order.conflictingSerials.join(', ')}. Check the truck and remove the scans from the incorrect order.</p>
          : status === 'ASSIGNED' && scansComplete && <p className="text-sm text-secondary-text">Waiting for the dispatcher to complete the load and issue stock.</p>}
        {status === 'COMPLETED' && can('inventory:read') && order.transactionIds?.length > 0 && (
          <div className="flex flex-wrap gap-2">{order.transactionIds.map((transaction, index) => (
            <Link key={transaction} className={actionClass} href={`/inventory/movements?transactionId=${transaction}`}>
              {order.transactionIds.length > 1 ? `Stock issue ${index + 1}` : 'View stock issue'}
            </Link>
          ))}</div>
        )}
      </header>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Products to load</h2>
        <div className="grid gap-3 lg:grid-cols-2">
          {(order.lines || []).map(line => <ProductCard key={lineKey(line)} line={line} scans={scansByLine.get(lineKey(line)) || []} status={status} />)}
        </div>
      </section>
      {status === 'ASSIGNED' && <button type="button" className={`${actionClass} text-red-600 dark:text-red-400 disabled:opacity-50`} disabled={cancelling} onClick={cancel}>{cancelling ? 'Cancelling…' : 'Cancel order'}</button>}
      {cancelError && <p role="alert" className="text-red-500">{cancelError}</p>}
    </>}
  </div>;
}

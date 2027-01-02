'use client';

import { formatDate, formatDateTime } from '@/utils/date.mjs';
import { formatDisplayName } from '@/utils/displayName.mjs';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';
import CustomInput from '@/Components/inputs/CustomInput';
import TextArea from '@/Components/inputs/TextArea';
import SubmitButton from '@/Components/buttons/SubmitButton';
import ItemSpecifications from '@/Components/Items/ItemSpecifications';
import useAuthz from '@/hooks/useAuthz';
import { packingCapacity, packingTypeName } from '@/utils/packingDisplay.mjs';
import { orderLineKey } from '@/utils/salesOrderPacking.mjs';
import { hasDispatchBalances, truckLines } from '@/utils/salesOrderDispatch.mjs';
import { wholeStockQuantity } from '@/utils/inventoryDisplay';
import { apiClient, getApiErrorMessage } from '@/lib/axiosInstance';
import { endpoint, FulfillmentStatus, OrderStatus, panel, primary, root, salesRequestId, secondary, useSalesData } from '../ui';
import { DispatchStatus } from '../../inventory/dispatch/dispatch-ui';

function DispatchForm({ order, onClose, refresh }) {
  const router = useRouter();
  const [form, setForm] = useState({ warehouseId: '', assignedTo: '', vehicleNo: order.vehicleNo || '', notes: '' });
  const [quantities, setQuantities] = useState(() => order.lines.map(line => String(line.assignableQuantity || '')));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(false);
  const pending = useRef(null);
  const inFlight = useRef(false);
  const set = key => event => setForm(current => ({ ...current, [key]: event.target.value }));
  const warehouses = useSalesData('/api/warehouses?limit=100');
  const assignees = useSalesData('/api/dispatch/assignees');
  const message = error || warehouses.message || assignees.message;
  async function submit(event) {
    event.preventDefault();
    if (inFlight.current) return;
    try {
      pending.current ||= { ...form, clientId: salesRequestId(), lines: truckLines(order, quantities) };
    } catch (cause) { setError(cause.message); return; }
    inFlight.current = true;
    setBusy(true);
    setError('');
    clientId.current ||= salesRequestId();
    try {
      const { data } = await apiClient.post(`${endpoint}/${order._id}/dispatch`, pending.current);
      void refresh();
      router.push(`/inventory/dispatch/${data._id}`);
    } catch (cause) {
      const status = cause.response?.status;
      if (!status || status >= 500 || status === 408) {
        setRetry(true);
        setError('The server did not confirm the result. Retry this same truck assignment to check it without creating a duplicate.');
      } else {
        pending.current = null;
        setRetry(false);
        setError(getApiErrorMessage(cause));
        if (status === 409) void refresh();
      }
      setBusy(false);
      inFlight.current = false;
    }
  }
  return <form className={`${panel} space-y-3`} onSubmit={submit}>
    <h2 className="font-semibold">Assign a truck</h2>
    <p className="text-sm">Enter just the quantity going on this truck. Leave a line blank or enter 0 to skip it. The rest stays on the order.</p>
    {message && <p role="alert" className="text-red-500">{message}</p>}
    {warehouses.data && assignees.data ? <fieldset disabled={busy || retry} className="space-y-3">
      <legend className="sr-only">Products and truck details</legend>
      {order.lines.map((line, i) => {
        if (line.assignableQuantity === 0 && !quantities[i]) return null;
        const packing = packingTypeName(line);
        return <div className="grid items-end gap-2 rounded-lg border border-current/15 p-3 sm:grid-cols-[1fr_12rem]" key={orderLineKey(line.itemId, line.packingOptionId || line.packingBomId)}>
          <div>
            <p className="font-medium">{formatDisplayName(line.name)}{packing ? ` · ${packing}` : ''}</p>
            <ItemSpecifications item={line} includeExtras={false} />
            <p className="text-sm text-secondary-text">{line.sku} · {line.assignableQuantity} {line.baseUom} available to assign</p>
          </div>
          <CustomInput label={`This truck (${line.baseUom})`} name={`truck-quantity-${i}`} type="number" min={0}
            max={line.assignableQuantity} step={wholeStockQuantity(line) ? 1 : '0.000001'} inputMode={wholeStockQuantity(line) ? 'numeric' : 'decimal'}
            parent_className="mb-0" value={quantities[i] || ''} placeholder="0"
            onChange={event => { const value = event.target.value; setQuantities(values => values.map((v, n) => n === i ? value : v)); }} />
        </div>;
      })}
      {!assignees.data.length && <p>No staff have dispatch execution permission.</p>}
      <div className="grid gap-x-4 sm:grid-cols-2">
        <AdaptiveSelectInput label="Warehouse" name="warehouseId" value={form.warehouseId} onChange={set('warehouseId')} options={warehouses.data.filter(row => row.status === 'active' || !row.status).map(row => ({ value: row._id, label: row.name }))} required force explicitSelection />
        <AdaptiveSelectInput label="Dispatcher" name="assignedTo" value={form.assignedTo} onChange={set('assignedTo')} options={assignees.data.map(row => ({ value: row._id, label: formatDisplayName(row.name) }))} required force explicitSelection />
        <CustomInput label="Vehicle number" name="vehicleNo" value={form.vehicleNo} onChange={set('vehicleNo')} required maxLength={32} />
      </div>
      <TextArea label="Loading instructions" name="notes" value={form.notes} onChange={set('notes')} maxLength={300} />
    </fieldset> : !message && <p role="status">Loading warehouses and dispatchers…</p>}
    <div className="flex flex-wrap gap-2">
      <SubmitButton label={retry ? 'Retry same assignment' : 'Assign truck'} loading={busy} disabled={!form.warehouseId || !form.assignedTo || !form.vehicleNo.trim()} />
      <button type="button" className={secondary} disabled={busy} onClick={onClose}>Back to order</button>
    </div>
  </form>;
}

function TruckHistory({ order, can }) {
  const loads = order.dispatches ?? (order.dispatch ? [{ ...order.dispatch, _id: order.dispatchOrderId }] : []);
  if (!loads.length) return null;
  return <section className={`${panel} space-y-3`}>
    <h2 className="font-semibold">Truck dispatches ({loads.length})</h2>
    <ul className="divide-y divide-current/15">{loads.map(load => <li key={load._id} className="space-y-2 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{load.vehicleNo || 'Truck dispatch'}</span><DispatchStatus status={load.status} />
        {load.completedAt && <span className="text-sm text-secondary-text">Dispatched {formatDateTime(load.completedAt)}</span>}
      </div>
      {load.lines?.length > 0 && <ul className="text-sm">{load.lines.map((line, i) => {
        const source = order.lines[line.salesLineIndex] || order.lines.find(candidate =>
          orderLineKey(candidate.itemId, candidate.packingOptionId || candidate.packingBomId) ===
          orderLineKey(line.itemId, line.packingOptionId || line.packingBomId)) || line;
        const packing = packingTypeName(source);
        return <li key={line.salesLineIndex ?? i}>{formatDisplayName(source.name) || source.sku || 'Product'}{packing ? ` · ${packing}` : ''} — {line.quantity} {source.baseUom}</li>;
      })}</ul>}
      <div className="flex flex-wrap gap-2">
        {can('dispatch:manage') && <Link className={secondary} href={`/inventory/dispatch/${load._id}`}>Open truck dispatch</Link>}
        {load.status === 'COMPLETED' && load.salesInvoiceId && (can('sales:post') || can('sales:read')) &&
          <Link className={secondary} href={`/sales/${load.salesInvoiceId}`}>View invoice</Link>}
        {load.status === 'COMPLETED' && !load.salesInvoiceId && can('sales:post') &&
          <Link className={secondary} href={`/sales/new?dispatchId=${load._id}`}>Invoice this truck</Link>}
        {can('inventory:read') && load.transactionIds?.map((transaction, index) => <Link key={transaction} className={secondary} href={`/inventory/movements?transactionId=${transaction}`}>
          {load.transactionIds.length > 1 ? `Stock issue ${index + 1}` : 'View stock issue'}
        </Link>)}
      </div>
    </li>)}</ul>
  </section>;
}

export default function SalesOrderDetail() {
  const { id } = useParams();
  const { can } = useAuthz();
  const office = can('salesorders:manage');
  const dispatch = office && can('dispatch:manage');
  const path = `${endpoint}/${encodeURIComponent(id)}`;
  const { data: order, message, mutate } = useSalesData(id && (office || can('salesorders:submit')) ? path : null);
  const [showDispatch, setShowDispatch] = useState(false);
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const isOpen = ['CONFIRMED', 'DISPATCH_ASSIGNED', 'PARTIALLY_DISPATCHED'].includes(order?.status);
  const hasBalances = hasDispatchBalances(order);
  const unassigned = isOpen && hasBalances && order.lines.some(line => line.assignableQuantity > 0);
  const canAssign = dispatch && can('warehouses:read') && unassigned && order.customerReady;
  async function cancel() {
    if (cancelling || !window.confirm(`Cancel ${order.number}?`)) return;
    setCancelling(true);
    setError('');
    try { await apiClient.post(`${path}/cancel`, {}); await mutate(); }
    catch (cause) { setError(getApiErrorMessage(cause)); }
    finally { setCancelling(false); }
  }
  return <section className="space-y-5 flex flex-col gap-3">
    <div className="flex justify-between gap-2"><Link href={root} className={secondary}>← Sales Orders</Link><button type="button" className={secondary} onClick={() => mutate()}>Refresh</button></div>
    {(message || error) && <p role="alert" className="text-red-500">{message || error}</p>}
    {!order && !message && <p role="status">Loading sales order…</p>}
    {order && <>
      <header className={`${panel} space-y-2`}>
        <div className="flex flex-wrap items-center gap-3"><h1 className="text-2xl font-semibold">{order.number}</h1><OrderStatus order={order} /><FulfillmentStatus status={order.fulfillmentStatus} /></div>
        <p className="text-lg font-medium">{order.customerName}</p>
        {order.requestedDispatchDate && <p>Requested dispatch: {formatDate(order.requestedDispatchDate)}</p>}
        {order.transportName && <p>Transporter: {order.transportName}</p>}
        {order.vehicleNo && <p>Requested vehicle: {order.vehicleNo}</p>}
        {order.notes && <p className="whitespace-pre-wrap break-words">{order.notes}</p>}
      </header>
      {isOpen && !order.customerReady && <aside className={`${panel} space-y-2`}>
        <h2 className="font-semibold">Customer setup needed</h2>
        <p className="text-sm">Before dispatch, the office must add the delivery address and set both customer status and lifecycle to Active.</p>
        {office && can('parties:read') && can('parties:write') && <Link className={secondary} href={`/parties/${order.customerId}/edit`}>Complete customer details</Link>}
      </aside>}
      <section className={`${panel} space-y-3`}>
        <h2 className="font-semibold">Confirmed products</h2>
        <ul className="divide-y divide-current/15">{order.lines.map(line => {
          const type = packingTypeName(line);
          const capacity = packingCapacity(line, line.baseUom);
          return <li key={orderLineKey(line.itemId, line.packingOptionId || line.packingBomId)} className="flex flex-wrap justify-between gap-3 py-3">
            <div className="min-w-0 space-y-1">
              <p className="font-medium">{formatDisplayName(line.name)}</p>
              <ItemSpecifications item={line} includeExtras={false} />
              <p className="text-xs text-secondary-text">Product SKU: {line.sku}</p>
              {type && <p className="text-sm"><span className="font-medium">{type}</span>{capacity && <span className="text-secondary-text"> · {capacity}</span>}</p>}
            </div>
            <div className="grid content-start gap-1 sm:justify-items-end">
              <p className="font-semibold">Ordered: {line.quantity} {line.baseUom}</p>
              {hasBalances && <dl className="text-sm">
                <div><dt className="inline">Dispatched: </dt><dd className="inline">{line.dispatchedQuantity} {line.baseUom}</dd></div>
                <div><dt className="inline">Remaining to ship: </dt><dd className="inline">{line.remainingQuantity} {line.baseUom}</dd></div>
                <div><dt className="inline">Assigned to open trucks: </dt><dd className="inline">{line.assignedQuantity} {line.baseUom}</dd></div>
                {isOpen && <div><dt className="inline">Available to assign: </dt><dd className="inline">{line.assignableQuantity} {line.baseUom}</dd></div>}
              </dl>}
              <FulfillmentStatus status={line.fulfillmentStatus} />
            </div>
          </li>;
        })}</ul>
      </section>
      <TruckHistory order={order} can={can} />
      {showDispatch && dispatch && can('warehouses:read') && <DispatchForm key={order._id} order={order} refresh={mutate} onClose={() => { setShowDispatch(false); void mutate(); }} />}
      <div className="flex flex-wrap gap-3">
        {canAssign && !showDispatch && <button type="button" className={primary} onClick={() => setShowDispatch(true)}>Assign a truck</button>}
        {isOpen && dispatch && !hasBalances && <p className="text-sm">Truck assignments require dispatch balances. Update the API and refresh this order.</p>}
        {unassigned && dispatch && !can('warehouses:read') && <p className="text-sm">Warehouse read access is required to assign a truck.</p>}
        {isOpen && hasBalances && !unassigned && !showDispatch && <p className="text-sm">All remaining quantities are assigned to open trucks.</p>}
        {office && order.status === 'CONFIRMED' && !showDispatch && <button type="button" className={`${secondary} text-red-600 dark:text-red-400`} disabled={cancelling} onClick={cancel}>Cancel sales order</button>}
      </div>
    </>}
  </section>;
}

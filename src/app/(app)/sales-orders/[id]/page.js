'use client';

import { formatDate } from '@/utils/date.mjs';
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
import { apiClient, getApiErrorMessage } from '@/lib/axiosInstance';
import { endpoint, FulfillmentStatus, OrderStatus, panel, primary, root, salesRequestId, secondary, useSalesData } from '../ui';

function DispatchForm({ order, onClose }) {
  const router = useRouter();
  const [form, setForm] = useState({ warehouseId: '', assignedTo: '', vehicleNo: order.vehicleNo || '', notes: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const clientId = useRef(null);
  const set = key => event => setForm(current => ({ ...current, [key]: event.target.value }));
  const warehouses = useSalesData('/api/warehouses?limit=100');
  const assignees = useSalesData('/api/dispatch/assignees');
  const message = error || warehouses.message || assignees.message;
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    clientId.current ||= salesRequestId();
    try {
      const { data } = await apiClient.post(`${endpoint}/${order._id}/dispatch`, { ...form, clientId: clientId.current });
      router.push(`/inventory/dispatch/${data._id}`);
    } catch (cause) { setError(getApiErrorMessage(cause)); setBusy(false); }
  }
  return <form className={`${panel} space-y-3`} onSubmit={submit}>
    <h2 className="font-semibold">Assign dispatch</h2><p className="text-sm">Customer, products and quantities carry over from this confirmed order.</p>
    {message && <p role="alert" className="text-red-500">{message}</p>}
    {warehouses.data && assignees.data && <>
      {!assignees.data.length && <p>No staff have dispatch execution permission.</p>}
      <div className="grid gap-x-4 sm:grid-cols-2">
        <AdaptiveSelectInput label="Warehouse" name="warehouseId" value={form.warehouseId} onChange={set('warehouseId')} options={warehouses.data.filter(row => row.status === 'active' || !row.status).map(row => ({ value: row._id, label: row.name }))} required force explicitSelection />
        <AdaptiveSelectInput label="Dispatcher" name="assignedTo" value={form.assignedTo} onChange={set('assignedTo')} options={assignees.data.map(row => ({ value: row._id, label: formatDisplayName(row.name) }))} required force explicitSelection />
        <CustomInput label="Vehicle number" name="vehicleNo" value={form.vehicleNo} onChange={set('vehicleNo')} required maxLength={32} />
      </div>
      <TextArea label="Loading instructions" name="notes" value={form.notes} onChange={set('notes')} maxLength={300} />
    </>}
    <div className="flex flex-wrap gap-2">
      <SubmitButton label="Assign dispatch" loading={busy} disabled={!form.warehouseId || !form.assignedTo || !form.vehicleNo.trim()} />
      <button type="button" className={secondary} disabled={busy} onClick={onClose}>Back to order</button>
    </div>
  </form>;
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
  const isOpen = order?.status === 'CONFIRMED';
  const canAssign = dispatch && can('warehouses:read') && isOpen && order.customerReady;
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
        {(order.dispatch?.vehicleNo || order.vehicleNo) && <p>Vehicle: {order.dispatch?.vehicleNo || order.vehicleNo}</p>}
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
              <p className="font-semibold">{line.quantity} {line.baseUom}</p>
              <FulfillmentStatus status={line.fulfillmentStatus} />
            </div>
          </li>;
        })}</ul>
      </section>
      {canAssign && showDispatch && <DispatchForm key={order._id} order={order} onClose={() => setShowDispatch(false)} />}
      <div className="flex flex-wrap gap-3">
        {canAssign && !showDispatch && <button type="button" className={primary} onClick={() => setShowDispatch(true)}>Create dispatch order</button>}
        {dispatch && isOpen && !can('warehouses:read') && <p className="text-sm">Warehouse read access is required to assign a dispatch.</p>}
        {can('dispatch:manage') && order.dispatchOrderId && <Link className={primary} href={`/inventory/dispatch/${order.dispatchOrderId}`}>Open dispatch order</Link>}
        {order.status === 'DISPATCHED' && order.dispatch?.salesInvoiceId && (can('sales:post') || can('sales:read')) &&
          <Link className={secondary} href={`/sales/${order.dispatch.salesInvoiceId}`}>View invoice</Link>}
        {order.status === 'DISPATCHED' && !order.dispatch?.salesInvoiceId && can('sales:post') &&
          <Link className={secondary} href={`/sales/new?dispatchId=${order.dispatchOrderId}`}>Invoice this dispatch</Link>}
        {can('inventory:read') && order.dispatch?.transactionIds?.map((transaction, index) => (
          <Link key={transaction} className={secondary} href={`/inventory/movements?transactionId=${transaction}`}>
            {order.dispatch.transactionIds.length > 1 ? `Stock issue ${index + 1}` : 'View stock issue'}
          </Link>
        ))}
        {office && isOpen && !showDispatch && <button type="button" className={`${secondary} text-red-600 dark:text-red-400`} disabled={cancelling} onClick={cancel}>Cancel sales order</button>}
      </div>
    </>}
  </section>;
}

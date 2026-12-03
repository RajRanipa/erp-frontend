'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient, getApiErrorMessage } from '@/lib/axiosInstance';
import useAuthz from '@/hooks/useAuthz';
import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';
import CustomInput from '@/Components/inputs/CustomInput';
import ItemSelectInput from '@/Components/inputs/ItemSelectInput';
import TextArea from '@/Components/inputs/TextArea';
import SubmitButton from '@/Components/buttons/SubmitButton';

const endpoint = '/api/dispatch/orders';
const blankLine = (key = 0) => ({ key, itemId: '', quantity: '', lotNo: '' });
const blankForm = () => ({ reference: '', vehicleNo: '', warehouseId: '', assignedTo: '', notes: '', lines: [blankLine()] });
const dispatchItems = { inventory: true, serialTracked: true };

export default function OfficeDispatch() {
  const { can } = useAuthz();
  const allowed = can('dispatch:manage');
  const [form, setForm] = useState(blankForm);
  const [setup, setSetup] = useState(null);
  const [orders, setOrders] = useState([]);
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [clientId, setClientId] = useState(null);
  const nextLineKey = useRef(1);
  const update = (key, value) => setForm(previous => ({ ...previous, [key]: value }));

  const refresh = useCallback(async () => {
    const result = await apiClient.get(endpoint);
    setOrders(result.data || []);
  }, []);

  useEffect(() => {
    if (!allowed) return;
    let live = true;
    Promise.all([
      apiClient.get('/api/warehouses', { params: { limit: 100 } }),
      apiClient.get('/api/dispatch/assignees'),
      apiClient.get(endpoint),
    ]).then(([warehouses, assignees, list]) => {
      if (!live) return;
      setSetup({ warehouses: warehouses.data || [], assignees: assignees.data || [] });
      setOrders(list.data || []);
    }).catch(cause => { if (live) setError(getApiErrorMessage(cause)); });
    return () => { live = false; };
  }, [allowed]);

  const inspect = async id => {
    try { setDetail((await apiClient.get(`${endpoint}/${id}`)).data); }
    catch (cause) { setError(getApiErrorMessage(cause)); }
  };

  const refreshOrders = async () => {
    setError('');
    try {
      await refresh();
      if (detail?._id) await inspect(detail._id);
    } catch (cause) { setError(getApiErrorMessage(cause)); }
  };

  const submit = async event => {
    event.preventDefault();
    if (busy) return;
    const id = clientId || Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, '0')).join('');
    setClientId(id);
    setBusy(true);
    setError('');
    try {
      const created = await apiClient.post(endpoint, { ...form, clientId: id,
        lines: form.lines.map(({ itemId, lotNo, quantity }) => ({ itemId, lotNo, quantity: Number(quantity) })) });
      setClientId(null);
      setForm(blankForm());
      setDetail(created.data);
      await refresh();
    } catch (cause) { setError(getApiErrorMessage(cause)); }
    finally { setBusy(false); }
  };

  const cancel = async () => {
    if (busy || !window.confirm('Cancel this dispatch order?')) return;
    setBusy(true);
    setError('');
    try {
      setDetail((await apiClient.post(`${endpoint}/${detail._id}/cancel`, {})).data);
      await refresh();
    } catch (cause) { setError(getApiErrorMessage(cause)); }
    finally { setBusy(false); }
  };

  if (!allowed) return <p className="p-4">Dispatch management access is required.</p>;
  return <main className="space-y-5 p-4">
    <h1 className="text-2xl font-semibold">Dispatch orders</h1>
    {error && <p role="alert" className="text-red-500">{error}</p>}
    {setup && <form onSubmit={submit} className="space-y-4 rounded-xl border border-current/20 p-4">
      <h2 className="font-semibold">Assign a truck load</h2>
      {setup.assignees.length === 0 && <p>No eligible dispatchers. Grant Dispatch execution to an active user’s role.</p>}
      <div className="grid gap-x-4 md:grid-cols-2">
        <CustomInput label="Office reference" name="reference" required maxLength={100} value={form.reference} onChange={event => update('reference', event.target.value)} />
        <CustomInput label="Vehicle number" name="vehicleNo" required maxLength={32} value={form.vehicleNo} onChange={event => update('vehicleNo', event.target.value)} />
        <AdaptiveSelectInput label="Warehouse" name="warehouseId" placeholder="Select warehouse" required force explicitSelection
          value={form.warehouseId} onChange={event => update('warehouseId', event.target.value)}
          options={setup.warehouses.map(row => ({ value: row._id, label: row.name }))} />
        <AdaptiveSelectInput label="Dispatcher" name="assignedTo" placeholder="Search dispatcher by name" required force explicitSelection
          emptyMessage="No matching dispatchers" value={form.assignedTo} onChange={event => update('assignedTo', event.target.value)}
          options={setup.assignees.map(row => ({ value: row._id, label: row.name }))} />
      </div>
      <TextArea label="Loading notes" name="notes" maxLength={500} value={form.notes} onChange={event => update('notes', event.target.value)} />
      {form.lines.map((line, index) => {
        const change = (key, value) => update('lines', form.lines.map((row, i) => i === index ? { ...row, [key]: value } : row));
        return <div className="grid gap-x-4 md:grid-cols-[2fr_1fr_1fr_auto]" key={line.key}>
          <ItemSelectInput label="Item" name={`item-${line.key}`} value={line.itemId} filters={dispatchItems}
            onChange={event => change('itemId', event.target.value)} required />
          <CustomInput label="Units" name={`units-${line.key}`} required type="number" min="1" max="1000" step="1" value={line.quantity} onChange={event => change('quantity', event.target.value)} />
          <CustomInput label="Stock lot (optional)" name={`lot-${line.key}`} maxLength={120} value={line.lotNo} onChange={event => change('lotNo', event.target.value)} />
          {form.lines.length > 1 && <button type="button" onClick={() => update('lines', form.lines.filter((_, i) => index !== i))}>Remove</button>}
        </div>;
      })}
      <div className="flex flex-wrap gap-3">
        <SubmitButton type="button" label="Add item" disabled={form.lines.length >= 30} onClick={() => update('lines', [...form.lines, blankLine(nextLineKey.current++)])} />
        <SubmitButton label="Assign dispatch" loading={busy} disabled={!setup.assignees.length || !form.assignedTo || form.lines.some(line => !line.itemId)} />
      </div>
    </form>}
    <div className="flex items-center justify-between"><h2 className="font-semibold">Recent orders</h2>
      <button onClick={refreshOrders}>Refresh</button></div>
    {orders.map(order => <button className="block w-full rounded border border-current/20 p-2 text-left" key={order._id} onClick={() => inspect(order._id)}>
      {order.reference} · {order.vehicleNo} · {order.status}
    </button>)}
    {detail && <section className="rounded-xl border border-current/20 p-4 space-y-2">
      <h2 className="font-semibold">{detail.reference} · {detail.vehicleNo} · {detail.status}</h2>
      {detail.lines.map(line => <p key={line.itemId}>{line.sku} · {line.name} · {line.quantity} units</p>)}
      <p>{detail.status === 'COMPLETED' ? 'Loaded serials' : 'Scanned serials'} ({detail.scans?.length || 0})</p>
      <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-4">
        {detail.scans?.map(scan => <li key={scan.serialNo}>
          <span className="font-mono">{scan.serialNo}</span>
          <span className="ml-2 text-sm text-secondary-text">{detail.lines.find(line => line.itemId === scan.itemId)?.sku}</span>
        </li>)}
      </ul>
      {detail.status === 'ASSIGNED' && <button className="text-red-500" onClick={cancel} disabled={busy}>Cancel order</button>}
    </section>}
  </main>;
}

'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiClient, getApiErrorMessage } from '@/lib/axiosInstance';
import useAuthz from '@/hooks/useAuthz';
import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';

const endpoint = '/api/dispatch/orders';
const blankLine = () => ({ itemId: '', quantity: '' });
const blankForm = () => ({ reference: '', vehicleNo: '', warehouseId: '', assignedTo: '', notes: '', lines: [blankLine()] });
const field = 'w-full rounded border border-current/25 bg-transparent p-2';

function Select({ label, name, value, options, onChange }) {
  return <AdaptiveSelectInput required label={label} name={name} value={value}
    placeholder={`Select ${label.toLowerCase()}`} options={options}
    onChange={event => onChange(event.target.value)} />;
}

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
  const [search, setSearch] = useState('');
  const [matches, setMatches] = useState([]);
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

  const findItems = async () => {
    setError('');
    try {
      const { data } = await apiClient.get('/api/item-master/items', {
        params: { search: search.trim(), serialTracked: 'true', status: 'active', limit: 30 },
      });
      const options = Array.isArray(data) ? data : (data?.items || []);
      setMatches(previous => [...new Map([...previous, ...options].map(item => [item._id, item])).values()]);
      if (options.length === 0) setError('No active serial-tracked items match that search.');
    } catch (cause) { setError(getApiErrorMessage(cause)); }
  };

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
        lines: form.lines.map(line => ({ ...line, quantity: Number(line.quantity) })) });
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
  const itemOptions = matches.map(item => ({ value: item._id, label: `${item.sku} · ${item.name}` }));
  return <main className="space-y-5 p-4">
    <h1 className="text-2xl font-semibold">Dispatch orders</h1>
    {error && <p role="alert" className="text-red-500">{error}</p>}
    {setup && <form onSubmit={submit} className="space-y-4 rounded-xl border border-current/20 p-4">
      <h2 className="font-semibold">Assign a truck load</h2>
      {setup.assignees.length === 0 && <p>Add Dispatch execution permission to an active dispatcher role.</p>}
      <div className="grid gap-3 md:grid-cols-2">
        <label>Office reference<input required maxLength={100} className={field} value={form.reference} onChange={e => update('reference', e.target.value)} /></label>
        <label>Vehicle number<input required maxLength={32} className={field} value={form.vehicleNo} onChange={e => update('vehicleNo', e.target.value)} /></label>
        <Select label="Warehouse" name="warehouseId" value={form.warehouseId} onChange={value => update('warehouseId', value)} options={setup.warehouses.map(row => ({ value: row._id, label: row.name }))} />
        <Select label="Dispatcher" name="assignedTo" value={form.assignedTo} onChange={value => update('assignedTo', value)} options={setup.assignees.map(row => ({ value: row._id, label: row.name }))} />
      </div>
      <label className="block">Loading notes<textarea maxLength={500} className={field} value={form.notes} onChange={e => update('notes', e.target.value)} /></label>
      <div className="flex gap-2">
        <input aria-label="Find a serial-tracked item" placeholder="Search an item by SKU or name" className={field} value={search} onChange={e => setSearch(e.target.value)}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void findItems(); } }} />
        <button type="button" className="px-3" onClick={findItems}>Search</button>
      </div>
      {form.lines.map((line, index) => {
        const change = (key, value) => update('lines', form.lines.map((row, i) => i === index ? { ...row, [key]: value } : row));
        return <div className="grid gap-2 md:grid-cols-[2fr_1fr_1fr_auto]" key={index}>
          <Select label="Item" name={`item-${index}`} value={line.itemId} options={itemOptions} onChange={value => change('itemId', value)} />
          <label>Units<input required className={field} type="number" min="1" max="1000" step="1" value={line.quantity} onChange={e => change('quantity', e.target.value)} /></label>
          <label>Stock lot (optional)<input className={field} maxLength={120} value={line.lotNo || ''} onChange={e => change('lotNo', e.target.value)} /></label>
          {form.lines.length > 1 && <button type="button" onClick={() => update('lines', form.lines.filter((_, i) => index !== i))}>Remove</button>}
        </div>;
      })}
      <div className="flex flex-wrap gap-3">
        <button type="button" disabled={form.lines.length >= 30} onClick={() => update('lines', [...form.lines, blankLine()])}>Add item</button>
        <button type="submit" disabled={busy || !setup.assignees.length} className="rounded bg-teal-700 px-4 py-2 text-white">{busy ? 'Saving…' : 'Assign dispatch'}</button>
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

'use client';

import { formatDisplayName } from '@/utils/displayName.mjs';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiClient, getApiErrorMessage } from '@/lib/axiosInstance';
import useAuthz from '@/hooks/useAuthz';
import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';
import CustomInput from '@/Components/inputs/CustomInput';
import ItemSelectInput from '@/Components/inputs/ItemSelectInput';
import TextArea from '@/Components/inputs/TextArea';
import SubmitButton from '@/Components/buttons/SubmitButton';
import { actionClass, DispatchBack, dispatchPath, ordersEndpoint, panelClass, useDispatchData } from '../dispatch-ui';

const blankLine = (key = 0) => ({ key, itemId: '', quantity: '', lotNo: '' });
const blankForm = () => ({ reference: '', vehicleNo: '', warehouseId: '', assignedTo: '', notes: '', lines: [blankLine()] });
const dispatchItems = { inventory: true, serialTracked: true };

export default function CreateDispatch() {
  const router = useRouter();
  const { can } = useAuthz();
  const allowed = can('dispatch:manage');
  const warehouses = useDispatchData('/api/warehouses?limit=100', allowed);
  const assignees = useDispatchData('/api/dispatch/assignees', allowed);
  const [form, setForm] = useState(blankForm);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const attempt = useRef(null);
  const nextLineKey = useRef(1);
  const update = (key, value) => setForm(previous => ({ ...previous, [key]: value }));

  const submit = async event => {
    event.preventDefault();
    if (busy) return;
    setError('');
    const lines = form.lines.map(({ itemId, lotNo, quantity }) => ({ itemId, lotNo, quantity: Number(quantity) }));
    if (new Set(lines.map(line => line.itemId)).size !== lines.length) {
      setError('Use only one line for each product.');
      return;
    }
    if (lines.some(line => !Number.isInteger(line.quantity) || line.quantity < 1) || lines.reduce((sum, line) => sum + line.quantity, 0) > 1000) {
      setError('Enter whole quantities with a total of no more than 1,000 units.');
      return;
    }
    attempt.current ||= Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, '0')).join('');
    setBusy(true);
    try {
      const { data } = await apiClient.post(ordersEndpoint, { ...form, clientId: attempt.current, lines });
      router.replace(`${dispatchPath}/${data._id}`);
    } catch (cause) {
      setError(getApiErrorMessage(cause));
      setBusy(false);
    }
  };

  if (!allowed) return <p className="p-4">Dispatch management access is required.</p>;
  const setupError = warehouses.error || assignees.error;
  return <main className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
    <DispatchBack />
    <header><h1 className="text-2xl font-semibold">Create dispatch order</h1>
      <p className="mt-1 text-sm text-secondary-text">Enter the truck details and products, then assign the load to a dispatcher.</p></header>
    {setupError && <div className="space-y-2"><p role="alert" className="text-red-500">{setupError}</p><button type="button" className={actionClass} onClick={() => { warehouses.refresh(); assignees.refresh(); }}>Retry</button></div>}
    {!setupError && (!warehouses.data || !assignees.data) && <p role="status">Loading warehouse and dispatcher options…</p>}
    {warehouses.data && assignees.data && <form onSubmit={submit} className="space-y-5">
      <section className={panelClass}>
        <h2 className="mb-3 font-semibold">Truck assignment</h2>
        {!assignees.data.length && <p className="mb-3 text-sm text-secondary-text">No eligible dispatchers. Grant Dispatch execution to an active user’s role.</p>}
        <div className="grid gap-x-4 md:grid-cols-2">
          <CustomInput label="Office reference" name="reference" required maxLength={100} value={form.reference} onChange={event => update('reference', event.target.value)} />
          <CustomInput label="Vehicle number" name="vehicleNo" required maxLength={32} value={form.vehicleNo} onChange={event => update('vehicleNo', event.target.value)} />
          <AdaptiveSelectInput label="Warehouse" name="warehouseId" placeholder="Select warehouse" required force explicitSelection value={form.warehouseId} onChange={event => update('warehouseId', event.target.value)} options={warehouses.data.map(row => ({ value: row._id, label: row.name }))} />
          <AdaptiveSelectInput label="Dispatcher" name="assignedTo" placeholder="Search dispatcher by name" required force explicitSelection emptyMessage="No matching dispatchers" value={form.assignedTo} onChange={event => update('assignedTo', event.target.value)} options={assignees.data.map(row => ({ value: row._id, label: formatDisplayName(row.name) }))} />
        </div>
        <TextArea label="Loading notes" name="notes" maxLength={500} value={form.notes} onChange={event => update('notes', event.target.value)} />
      </section>
      <section className={`${panelClass} space-y-3`}>
        <h2 className="font-semibold">Products to load</h2>
        {form.lines.map((line, index) => {
          const change = (key, value) => update('lines', form.lines.map((row, i) => i === index ? { ...row, [key]: value } : row));
          return <div className="grid gap-x-4 md:grid-cols-[2fr_1fr_1fr_auto]" key={line.key}>
            <ItemSelectInput label="Item" name={`item-${line.key}`} value={line.itemId} filters={dispatchItems} onChange={event => change('itemId', event.target.value)} required />
            <CustomInput label="Units" name={`units-${line.key}`} required type="number" min="1" max="1000" step="1" value={line.quantity} onChange={event => change('quantity', event.target.value)} />
            <CustomInput label="Stock lot (optional)" name={`lot-${line.key}`} maxLength={120} value={line.lotNo} onChange={event => change('lotNo', event.target.value)} />
            {form.lines.length > 1 && <button type="button" className={`${actionClass} self-center`} aria-label={`Remove item ${index + 1}`} onClick={() => update('lines', form.lines.filter((_, i) => index !== i))}>Remove</button>}
          </div>;
        })}
        <button type="button" className={`${actionClass} disabled:opacity-50`} disabled={busy || form.lines.length >= 30} onClick={() => update('lines', [...form.lines, blankLine(nextLineKey.current++)])}>+ Add item</button>
      </section>
      {error && <p role="alert" className="text-red-500">{error}</p>}
      <SubmitButton label="Assign dispatch" loading={busy} disabled={!form.warehouseId || !form.assignedTo || form.lines.some(line => !line.itemId)} />
    </form>}
  </main>;
}

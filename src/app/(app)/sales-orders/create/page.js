'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';
import ItemSelectInput from '@/Components/inputs/ItemSelectInput';
import CustomInput from '@/Components/inputs/CustomInput';
import CheckBox from '@/Components/inputs/CheckBox';
import TextArea from '@/Components/inputs/TextArea';
import SubmitButton from '@/Components/buttons/SubmitButton';
import StatusNotice from '@/Components/StatusNotice';
import OrderPackingChoice from '@/Components/Sales/OrderPackingChoice';
import useAuthz from '@/hooks/useAuthz';
import { apiClient, getApiErrorMessage } from '@/lib/axiosInstance';
import { validStockQuantity, wholeStockQuantity } from '@/utils/inventoryDisplay';
import { defaultPackingId, findPackingChoice, orderLineKey, packingChoices, salesLinePayload, usedPackingChoiceIds } from '@/utils/salesOrderPacking.mjs';
import { endpoint, panel, root, salesRequestId, secondary, useSalesData } from '../ui';
import { cn } from '@/utils/cn';

const searchItems = ({ search }, signal) => apiClient.get('/api/inventory/stock', { params: { view: 'sales-picker', search }, signal });
const blank = key => ({ key, itemId: '', quantity: '', item: null, packingOptionId: '' });
const completeLine = line => Boolean(line.itemId) && validStockQuantity(line.quantity, line.item)
  && !line.item?.packingSetupRequired
  && (!line.item?.packingOptions?.length || Boolean(findPackingChoice(line.item, line.packingOptionId)));

export default function NewSalesOrder() {
  const router = useRouter();
  const { can } = useAuthz();
  const allowed = can('salesorders:submit');
  const [newCustomer, setNewCustomer] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customer, setCustomer] = useState(null);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [lines, setLines] = useState([blank(0)]);
  const [form, setForm] = useState({ requestedDispatchDate: '', transportName: '', vehicleNo: '', notes: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const clientId = useRef(null);
  const key = useRef(1);
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim().slice(0, 100)), 200);
    return () => clearTimeout(timer);
  }, [search]);
  const customers = useSalesData(allowed && !newCustomer ? `${endpoint}/customers?search=${encodeURIComponent(query)}` : null);
  const customerRows = new Map((customers.data || []).map(row => [row._id, row]));
  if (customer && !customerRows.has(customer._id)) customerRows.set(customer._id, customer);
  const change = field => event => setForm(current => ({ ...current, [field]: event.target.value }));

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (lines.some(line => line.item?.packingSetupRequired)) {
      setError('Set up an approved packing option for each product that requires one.');
      return;
    }
    if (lines.some(line => !completeLine(line))) {
      setError('Complete the item, packing and quantity on each product line.');
      return;
    }
    const items = lines.map(salesLinePayload);
    if (new Set(items.map(line => orderLineKey(line.itemId, line.packingOptionId))).size !== items.length) {
      setError('This product and packing are already on another line. Update its quantity instead.');
      return;
    }
    if (newCustomer ? customerName.trim().length < 2 : !customer) {
      setError('Choose an existing customer or enter a new customer name.');
      return;
    }
    clientId.current ||= salesRequestId();
    setBusy(true);
    setError('');
    try {
      const { data } = await apiClient.post(endpoint, { clientId: clientId.current, ...form, lines: items,
        ...(newCustomer ? { newCustomerName: customerName } : { customerId: customer._id }) });
      router.replace(`${root}/${data._id}`);
    } catch (cause) { setError(getApiErrorMessage(cause)); setBusy(false); }
  }

  function changeItem(lineKey, item) {
    const itemId = String(item?._id || '');
    setLines(current => current.map(row => {
      if (row.key !== lineKey) return row;
      const sameItem = itemId === row.itemId;
      const used = usedPackingChoiceIds(current, itemId, lineKey);
      const packingOptionId = sameItem && findPackingChoice(item, row.packingOptionId) && !used.has(row.packingOptionId)
        ? row.packingOptionId : defaultPackingId(item, used);
      return { ...row, itemId, item, packingOptionId, quantity: sameItem ? row.quantity : '' };
    }));
    setError('');
  }

  function changePacking(lineKey, packingOptionId) {
    setLines(current => current.map(row => row.key === lineKey ? { ...row, packingOptionId } : row));
    setError('');
  }

  function addLine(item) {
    const nextKey = key.current++;
    setLines(current => {
      if (current.length >= 30) return current;
      const line = blank(nextKey);
      if (item) {
        const itemId = String(item._id);
        line.item = item;
        line.itemId = itemId;
        line.packingOptionId = defaultPackingId(item, usedPackingChoiceIds(current, itemId, nextKey));
      }
      return [...current, line];
    });
  }

  if (!allowed) return <p className="p-5">Sales order submission access is required.</p>;
  return <section className="space-y-5 flex flex-col gap-3">
    <Link className={cn(secondary, "w-fit")} href={root}>← Sales Orders</Link>
    <header><h1 className="text-2xl font-semibold">New sales order</h1><p className="mt-1 text-sm">You can order finished goods before stock is available. Stock is issued when dispatch is completed.</p></header>
    <form className="space-y-4 flex flex-col gap-3" onSubmit={submit}>
      <section className={panel}>
        <h2 className="mb-2 font-semibold">Customer</h2>
        <CheckBox name="newCustomer" label="New customer (name only)" labelPlacement="inline"
          parent_className="w-fit" checked={newCustomer} disabled={busy}
          onChange={event => setNewCustomer(event.target.checked)} />
        {newCustomer ? <><CustomInput label="Customer name" name="newCustomerName" required maxLength={160} value={customerName} onChange={event => setCustomerName(event.target.value)} />
          <p className="text-sm">The office will complete and activate this customer before dispatch.</p></> :
          <AdaptiveSelectInput label="Existing customer" name="customerId" value={customer?._id || ''} placeholder="Search customer name" required force explicitSelection remoteSearch
            onSearch={setSearch} searching={customers.isLoading} emptyMessage={customers.message || 'No customers found'}
            options={[...customerRows.values()].map(row => ({ value: row._id, label: `${row.name}${row.status === 'inactive' || row.lifecycleStage === 'ONBOARDING' ? ' · Draft' : ''}${row.code ? ` · ${row.code}` : ''}` }))}
            onChange={event => setCustomer(customerRows.get(event.target.value) || null)} />}
      </section>
      <section className={`${panel} space-y-4`}>
        <div><h2 className="font-semibold">Products</h2><p className="text-sm text-secondary-text">Enter the number of rolls or other stock units, not the number of boxes. Use a separate line for each packing type.</p></div>
        {lines.map((line, index) => {
          const unavailable = usedPackingChoiceIds(lines, line.itemId, line.key);
          const used = usedPackingChoiceIds(lines, line.itemId, null);
          const canAddVariant = completeLine(line) && packingChoices(line.item).some(option => !used.has(String(option._id)));
          return <fieldset className="min-w-0 space-y-3 rounded-xl border border-current/15 px-3 pb-3 sm:px-4" key={line.key} disabled={busy}>
            <legend className="px-1 text-sm font-medium text-secondary-text">Line {index + 1}</legend>
            <div className="grid items-start gap-x-4 sm:grid-cols-[minmax(0,2fr)_minmax(8rem,1fr)]">
              <ItemSelectInput label="Item" name={`item-${line.key}`} value={line.itemId} selectedItem={line.item}
                searchItems={searchItems} required onItemChange={item => changeItem(line.key, item)} />
              <CustomInput type="number" min={wholeStockQuantity(line.item) ? 1 : 0.000001} step={wholeStockQuantity(line.item) ? 1 : 0.000001}
                label={line.item?.baseUom ? `Quantity (${line.item.baseUom})` : 'Quantity'}
                name={`quantity-${line.key}`} value={line.quantity} required
                onChange={event => setLines(current => current.map(row => row.key === line.key ? { ...row, quantity: event.target.value } : row))} />
            </div>
            <OrderPackingChoice item={line.item} name={`packing-${line.key}`} value={line.packingOptionId}
              unavailable={unavailable} onChange={event => changePacking(line.key, event.target.value)} />
            {line.item?.packingSetupRequired && <StatusNotice severity="error">Set up an approved packing option for this item before submitting the order.</StatusNotice>}
            {(canAddVariant || lines.length > 1) && <div className="flex flex-wrap items-center gap-2">
              {canAddVariant && <button type="button" className={secondary} disabled={lines.length >= 30 || lines.some(row => !completeLine(row))}
                onClick={() => addLine(line.item)}>Add another packing</button>}
              {lines.length > 1 && <button className={secondary} type="button" aria-label={`Remove line ${index + 1}`}
                onClick={() => setLines(current => current.filter(row => row.key !== line.key))}>Remove line</button>}
            </div>}
          </fieldset>;
        })}
        <button className={secondary} disabled={busy || lines.length >= 30 || lines.some(line => !completeLine(line))}
          type="button" onClick={() => addLine(null)}>+ Add item</button>
      </section>
      <section className={panel}>
        <h2 className="mb-3 font-semibold">Dispatch preferences <span className="font-normal">(optional)</span></h2>
        <div className="grid gap-x-3 sm:grid-cols-3">
          <CustomInput label="Requested dispatch date" name="requestedDispatchDate" type="date" value={form.requestedDispatchDate} onChange={change('requestedDispatchDate')} />
          <CustomInput label="Transporter" name="transportName" maxLength={120} value={form.transportName} onChange={change('transportName')} />
          <CustomInput label="Vehicle number" name="vehicleNo" maxLength={32} value={form.vehicleNo} onChange={change('vehicleNo')} />
        </div>
        <TextArea label="Order notes" name="notes" maxLength={500} value={form.notes} onChange={change('notes')} />
      </section>
      {error && <StatusNotice severity="error">{error}</StatusNotice>}
      <SubmitButton label="Confirm and send to office" loading={busy} className='w-fit'/>
    </form>
  </section>;
}

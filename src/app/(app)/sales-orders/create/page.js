'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';
import ItemSelectInput, { ItemStockAvailability } from '@/Components/inputs/ItemSelectInput';
import SelectInput from '@/Components/inputs/SelectInput';
import CustomInput from '@/Components/inputs/CustomInput';
import TextArea from '@/Components/inputs/TextArea';
import SubmitButton from '@/Components/buttons/SubmitButton';
import useAuthz from '@/hooks/useAuthz';
import { apiClient, getApiErrorMessage } from '@/lib/axiosInstance';
import { validStockQuantity, wholeStockQuantity } from '@/utils/inventoryDisplay';
import { endpoint, panel, root, salesRequestId, secondary, useSalesData } from '../ui';

const searchItems = ({ search }, signal) => apiClient.get('/api/inventory/stock', { params: { view: 'sales-picker', search }, signal });
const blank = key => ({ key, itemId: '', quantity: '', item: null, packingOptionId: '' });
const completeLine = line => Boolean(line.itemId) && validStockQuantity(line.quantity, line.item)
  && (!line.item?.packingOptions?.length || Boolean(line.packingOptionId));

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
    const items = lines.map(({ itemId, quantity, item, packingOptionId }) => {
      const option = item?.packingOptions?.find(row => row._id === packingOptionId);
      return { itemId, quantity: Number(quantity), ...(option && { packingOptionId, packingOptionRevision: option.revision }) };
    });
    if (lines.some(line => !completeLine(line))) {
      setError('Choose the item, its available packing option and a quantity in the stock unit.');
      return;
    }
    if (new Set(items.map(line => [line.itemId, line.packingOptionId].join('/'))).size !== items.length) {
      setError('Combine lines with the same item and packing option into one quantity.');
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

  if (!allowed) return <p className="p-5">Sales order submission access is required.</p>;
  return <section className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
    <Link className={secondary} href={root}>← Sales Orders</Link>
    <header><h1 className="text-2xl font-semibold">New sales order</h1><p className="mt-1 text-sm">Send the confirmed order to the office. Stock is issued when dispatch is completed.</p></header>
    <form className="space-y-4" onSubmit={submit}>
      <section className={panel}>
        <h2 className="mb-2 font-semibold">Customer</h2>
        <label className="mb-3 flex w-fit items-center gap-2 text-sm"><input type="checkbox" checked={newCustomer} onChange={event => setNewCustomer(event.target.checked)} /> New customer (name only)</label>
        {newCustomer ? <><CustomInput label="Customer name" name="newCustomerName" required maxLength={160} value={customerName} onChange={event => setCustomerName(event.target.value)} />
          <p className="text-sm">The office will complete and activate this customer before dispatch.</p></> :
          <AdaptiveSelectInput label="Existing customer" name="customerId" value={customer?._id || ''} placeholder="Search customer name" required force explicitSelection remoteSearch
            onSearch={setSearch} searching={customers.isLoading} emptyMessage={customers.message || 'No customers found'}
            options={[...customerRows.values()].map(row => ({ value: row._id, label: `${row.name}${row.status === 'inactive' || row.lifecycleStage === 'ONBOARDING' ? ' · Draft' : ''}${row.code ? ` · ${row.code}` : ''}` }))}
            onChange={event => setCustomer(customerRows.get(event.target.value) || null)} />}
      </section>
      <section className={`${panel} space-y-3`}>
        <div><h2 className="font-semibold">Products</h2><p className="text-sm">Enter each quantity in the item’s stock unit.</p></div>
        {lines.map(line => <div className="grid items-start gap-x-3 sm:grid-cols-[2fr_1fr_auto]" key={line.key}>
          <div>
            <ItemSelectInput label="Item" name={`item-${line.key}`} value={line.itemId} searchItems={searchItems} required
              onItemChange={item => setLines(current => {
                const itemId = item?._id || '';
                const options = item?.packingOptions || [];
                return current.map(row => row.key === line.key ? { ...row, itemId, item,
                  quantity: itemId === row.itemId ? row.quantity : '',
                  packingOptionId: itemId === row.itemId && options.some(option => option._id === row.packingOptionId)
                    ? row.packingOptionId : options.length === 1 ? options[0]._id : '',
                } : row);
              })} />
            {line.item?.packingOptions?.length > 0 && <SelectInput label="Packing option" name={`packing-${line.key}`}
              value={line.packingOptionId} required placeholder="Choose packing"
              options={line.item.packingOptions.map(option => ({ value: option._id,
                label: `${option.label} · ${option.unitsPerPack} ${line.item.baseUom} per pack` }))}
              onChange={event => setLines(current => current.map(row => row.key === line.key
                ? { ...row, packingOptionId: event.target.value } : row))} />}
            {line.item && <div className="-mt-2 mb-3"><ItemStockAvailability item={line.item} /></div>}
          </div>
          <CustomInput type="number" min={wholeStockQuantity(line.item) ? 1 : 0.000001} step={wholeStockQuantity(line.item) ? 1 : 0.000001} label={line.item?.baseUom ? `Quantity (${line.item.baseUom})` : 'Quantity'} name={`quantity-${line.key}`} value={line.quantity} required
            onChange={event => setLines(current => current.map(row => row.key === line.key ? { ...row, quantity: event.target.value } : row))} />
          {lines.length > 1 && <button className={secondary} type="button" onClick={() => setLines(current => current.filter(row => row.key !== line.key))}>Remove</button>}
        </div>)}
        <button className={secondary} disabled={lines.length >= 30 || lines.some(line => !completeLine(line))} type="button" onClick={() => setLines(current => [...current, blank(key.current++)])}>+ Add item</button>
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
      {error && <p className="text-red-500" role="alert">{error}</p>}
      <SubmitButton label="Confirm and send to office" loading={busy} />
    </form>
  </section>;
}

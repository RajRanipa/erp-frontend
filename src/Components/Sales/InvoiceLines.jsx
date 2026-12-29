'use client';

import { useRef } from 'react';
import CheckBox from '@/Components/inputs/CheckBox';
import CustomInput from '@/Components/inputs/CustomInput';
import ItemSelectInput from '@/Components/inputs/ItemSelectInput';
import { apiClient } from '@/lib/axiosInstance';
import { wholeStockQuantity } from '@/utils/inventoryDisplay';

async function searchItems({ search = '' }, signal) {
  const { data } = await apiClient.get('/api/sales/items', { params: { search: search.slice(0, 100) }, signal });
  return { data: data.map(row => ({
    ...row, name: row.attributes?.length ? row.name : row.description || row.name, baseUom: row.unit,
  })) };
}

export function serviceLine(key) {
  return { key, description: '', unit: '', quantity: '1', rate: '', hsn: '', gstRate: '', discountPercent: '0' };
}

export function goodsLine(key, item = null) {
  return {
    ...serviceLine(key), pending: true, item, itemId: item?._id || '', description: item?.description || item?.name || '',
    unit: item?.unit || '', quantity: '',
  };
}

export function dispatchLine(item, index) {
  return {
    ...serviceLine(`goods-${index}`), itemId: item.itemId, sku: item.sku,
    description: item.description, unit: item.unit, quantity: item.quantity,
  };
}

export function invoiceLinePayload({ description, itemId, unit, quantity, hsn, rate, gstRate, discountPercent }) {
  return {
    ...(itemId ? { itemId } : {}), description: description.trim(), unit: unit.trim(), quantity,
    hsn: hsn.trim(), rate, gstRate, discountPercent: discountPercent || '0',
  };
}

function BillingQuantity({ line, update }) {
  const { unit, quantity, key } = line;
  if (line.pending) {
    const step = wholeStockQuantity(line.item) ? 1 : 0.000001;
    return <div className="col-span-2">
      <CustomInput name={`quantity-${key}`} label={unit ? `Quantity (${unit})` : 'Quantity'} type="number" required
        value={quantity} min={step} step={step} inlineError parent_className="mb-0"
        onChange={e => update({ quantity: e.target.value })} />
    </div>;
  }
  if (!line.itemId) return <>
    <CustomInput name={`quantity-${key}`} label="Quantity" type="number" required
      value={quantity} min="0.000001" step="0.000001" inlineError parent_className="mb-0"
      onChange={e => update({ quantity: e.target.value })} />
    <CustomInput name={`unit-${key}`} label="Unit" value={unit} required maxLength={32} placeholder="e.g. hour"
      inlineError parent_className="mb-0" onChange={e => update({ unit: e.target.value })} />
  </>;

  return <div className="col-span-2">
    <div className="mb-1 text-sm font-medium text-primary-text">Billed quantity</div>
    <p className="rounded-lg bg-white-100 px-3 py-2 font-medium tabular-nums">{quantity} {unit}</p>
  </div>;
}

export default function InvoiceLines({ billFirst, lines, setLines, taxInclusive, setTaxInclusive, roundOff, setRoundOff }) {
  const next = useRef(1);
  const goodsCount = lines.filter(row => row.pending).length;
  function addLine(goods) {
    const key = `line-${next.current++}`;
    setLines(current => goods
      ? [...current.slice(0, goodsCount), goodsLine(key), ...current.slice(goodsCount)]
      : [...current, serviceLine(key)]);
    requestAnimationFrame(() => document.getElementById(`description-${key}`)?.focus());
  }
  return <section className="rounded-xl border border-white-200">
    <header className="flex flex-wrap items-center justify-between gap-3 p-4">
      <h2 className="font-semibold">Invoice lines <span className="ml-1 rounded bg-white-100 px-2 text-sm">{lines.length}</span></h2>
      <div className="flex flex-wrap gap-2 text-sm">
        <CheckBox label="Rates include GST" name="taxInclusive" labelPlacement="inline" parent_className="mb-0 w-auto"
          checked={taxInclusive} onChange={event => setTaxInclusive(event.target.checked)} />
        <CheckBox label="Round total to ₹1" name="roundOff" labelPlacement="inline" parent_className="mb-0 w-auto"
          checked={roundOff} onChange={event => setRoundOff(event.target.checked)} />
      </div>
    </header>
    {lines.map((line, index) => {
      const goods = line.pending || line.itemId;
      const update = patch => setLines(current => current.map(row => row.key === line.key ? { ...row, ...patch } : row));
      const field = key => ({
        name: `${key}-${line.key}`, value: line[key], inlineError: true, parent_className: 'mb-0',
        onChange: event => update({ [key]: event.target.value }),
      });
      return <div key={line.key} className="flex flex-col gap-3 border-t border-white-100 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-primary-text">#{index + 1}</span>
            {line.pending ? <strong>Goods · {line.item?.sku || 'Choose item'}</strong> : line.itemId ? <>
              <strong>{line.description}</strong>
              {line.sku && <span className="text-secondary-text">{line.sku}</span>}
              <span className="rounded-md bg-teal-600/10 px-2 py-1 text-xs font-medium text-teal-800 dark:text-teal-200">
                {line.quantity} {line.unit} dispatched
              </span>
            </> : <strong>Service</strong>}
          </div>
          {(line.pending ? goodsCount > 1 : !line.itemId && lines.length > 1) && <button type="button" className="text-sm text-error hover:underline"
            aria-label={`Remove line ${index + 1}`}
            onClick={() => setLines(current => current.filter(row => row.key !== line.key))}>Remove</button>}
        </div>
        {line.pending ? <ItemSelectInput name={`description-${line.key}`} label="Item" required
          value={line.itemId} selectedItem={line.item} searchItems={searchItems}
          description={line.item && <p className="text-sm text-secondary-text">{line.description}</p>}
          excludedItemIds={lines.filter(row => row.key !== line.key && row.itemId).map(row => row.itemId)}
          onItemChange={item => {
            if (item?._id !== line.itemId) update(goodsLine(line.key, item));
          }} /> :
          !line.itemId && <CustomInput {...field('description')} label="Description" required maxLength={500} />}
        <div className="grid grid-cols-2 items-start gap-3 md:grid-cols-6">
          <BillingQuantity line={line} update={update} />
          <CustomInput {...field('hsn')} label={goods ? 'HSN' : 'SAC'} placeholder={goods ? '4, 6 or 8 digits' : '99••••'}
            inputMode="numeric" maxLength={goods ? 8 : 6} required onInpute={event => {
              const input = event.target;
              const valid = goods ? /^(?!99)(?!0+$)\d{4}(?:\d{2}){0,2}$/ : /^99\d{4}$/;
              input.setCustomValidity(!input.value || valid.test(input.value) ? '' : goods
                ? 'Enter a 4, 6 or 8 digit goods HSN.' : 'Enter a six-digit SAC starting with 99.');
            }} />
          <CustomInput {...field('rate')} label={line.unit ? `₹ per ${line.unit}` : 'Rate (₹)'} type="number"
            min="0.0001" step="0.0001" required />
          <CustomInput {...field('discountPercent')} label="Discount %" min="0" max="99.999" step="0.001" type="number" />
          <CustomInput {...field('gstRate')} label="GST %" type="number" min="0" max="100" step="0.001" required />
        </div>
      </div>;
    })}
    <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-white-100 p-4 text-sm">
      <div className="flex flex-wrap gap-2">
        {billFirst && <button type="button" className="rounded-lg border border-white-200 px-3 py-2 hover:bg-white-100 disabled:opacity-50"
          disabled={lines.length >= 100 || goodsCount >= 30} onClick={() => addLine(true)}>+ Add item</button>}
        <button type="button" className="rounded-lg border border-white-200 px-3 py-2 hover:bg-white-100 disabled:opacity-50"
          disabled={lines.length >= 100} onClick={() => addLine(false)}>+ Add service</button>
      </div>
      <span className="text-primary-text">Enter the full GST rate for each line.</span>
    </footer>
  </section>;
}

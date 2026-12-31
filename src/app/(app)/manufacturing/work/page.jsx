'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';
import CustomInput from '@/Components/inputs/CustomInput';
import ItemSelectInput from '@/Components/inputs/ItemSelectInput';
import SubmitButton from '@/Components/buttons/SubmitButton';
import StatusNotice from '@/Components/StatusNotice';
import ProductionStatus from '@/Components/ProductionStatus';
import useAuthz from '@/hooks/useAuthz';
import { useWarehouses } from '@/hooks/useWarehouses';
import { apiClient, getApiErrorMessage } from '@/lib/axiosInstance';
import { formatDisplayName } from '@/utils/displayName.mjs';
import { formatDate } from '@/utils/date.mjs';
import { FulfillmentStatus, panel, salesRequestId, secondary, useSalesData } from '../../sales-orders/ui';

const base = '/api/manufacturing';
const searchIngredients = ({ search, limit }, signal) =>
  apiClient.get(`${base}/board-work/ingredients`, { params: { search, limit }, signal });
const families = ['BOARD', 'BLANKET', 'BULK', 'MODULE', 'PAPER'].map(value => ({ value, label: formatDisplayName(value.toLowerCase()) }));
const priorities = [{ value: '1', label: 'First' }, { value: '2', label: 'Normal' }, { value: '3', label: 'Later' }];
const reportFields = [['mixes', 'Mixing batches'], ['drawn', 'Drawn'], ['dried', 'Dried'],
  ['edged', 'Edged and sized'], ['packed', 'Packed'], ['rejected', 'Rejected']];
const stageLabels = { DRAWN: 'Ready for drying', DRYING: 'Drying', DRIED_AWAITING_QC: 'Ready for edging', EDGED: 'Ready to pack' };
const activityLabels = { BOARD_MIX: 'Mixing batch', BOARD_DRAW: 'Drawing', BOARD_DRIED_AWAITING_QC: 'Drying complete',
  BOARD_EDGED: 'Edging and sizing', BOARD_PACKING: 'Packing', BOARD_QC: 'Inspection' };

function BoardWorkForm({ plan, warehouses, onClose, onSaved }) {
  const [source, setSource] = useState('');
  const [destination, setDestination] = useState('');
  const [priority, setPriority] = useState('2');
  const [quantity, setQuantity] = useState(plan?.line.suggestedQuantity ?? '');
  const [materials, setMaterials] = useState([{ key: 0, item: null, quantity: '' }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const next = useRef(1);
  const key = useRef(salesRequestId());
  const defaultWarehouse = warehouses.length === 1 ? warehouses[0].value : '';
  const changeMaterial = (id, patch) => setMaterials(rows => rows.map(row => row.key === id ? { ...row, ...patch } : row));
  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const response = plan
        ? await apiClient.post(`${base}/orders/board-sales-demand/${plan.order._id}/plan`, {
          lineIndex: plan.line.lineIndex, sourceWarehouseId: source || defaultWarehouse,
          outputWarehouseId: destination || defaultWarehouse, plannedQuantity: Number(quantity), priority: Number(priority),
        }, { headers: { 'Idempotency-Key': key.current } })
        : await apiClient.post(`${base}/board-work/mixes`, {
          warehouseId: source || defaultWarehouse,
          materials: materials.map(row => ({ itemId: row.item?._id, quantity: Number(row.quantity) })),
        }, { headers: { 'Idempotency-Key': key.current } });
      onSaved(plan ? response.data?._id : null);
    } catch (cause) {
      setError(getApiErrorMessage(cause));
      if (cause?.response?.status < 500) key.current = salesRequestId();
    } finally {
      setBusy(false);
    }
  }
  return <form className={`${panel} space-y-3`} onSubmit={submit}>
    <h2 className="font-semibold">{plan ? `Plan drawing for ${plan.order.number}` : 'Record Board mixing batch'}</h2>
    {plan && <p className="text-sm">{plan.line.name} · {plan.line.sku}</p>}
    {error && <StatusNotice severity="error">{error}</StatusNotice>}
    <fieldset disabled={busy} className="grid gap-x-3 sm:grid-cols-2">
      <AdaptiveSelectInput label="Material warehouse" name="source" options={warehouses} required
        value={source || defaultWarehouse} onChange={event => setSource(event.target.value)} />
      {plan && <>
        <AdaptiveSelectInput label="Output warehouse" name="destination" options={warehouses} required
          value={destination || defaultWarehouse} onChange={event => setDestination(event.target.value)} />
        <CustomInput label="Planned quantity" type="number" min="1" step="1"
          value={quantity} onChange={event => setQuantity(event.target.value)} required />
        <AdaptiveSelectInput label="Priority" name="priority" value={priority} options={priorities}
          onChange={event => setPriority(event.target.value)} required />
      </>}
    </fieldset>
    {plan && <p className="text-sm text-secondary-text">
      Suggested {plan.line.suggestedQuantity} {plan.line.baseUom} for this sale. You can plan extra Boards.
    </p>}
    {!plan && materials.map(row => <div key={row.key} className="grid items-start gap-x-3 sm:grid-cols-[2fr_1fr_auto]">
      <ItemSelectInput label="Ingredient" name={`ingredient-${row.key}`} searchItems={searchIngredients}
        value={row.item?._id || ''} selectedItem={row.item} onItemChange={item => changeMaterial(row.key, { item })} required />
      <CustomInput label={`Actual quantity${row.item?.baseUom ? ` (${row.item.baseUom})` : ''}`} type="number" min="0.000001"
        step="any" value={row.quantity} onChange={event => changeMaterial(row.key, { quantity: event.target.value })} required />
      {materials.length > 1 && <button type="button" className={`${secondary} sm:mt-5`} disabled={busy}
        onClick={() => setMaterials(rows => rows.filter(item => item.key !== row.key))}>Remove</button>}
    </div>)}
    <div className="flex flex-wrap gap-2">
      {!plan && <button type="button" className={secondary} disabled={busy || materials.length >= 30}
        onClick={() => setMaterials(rows => [...rows, { key: next.current++, item: null, quantity: '' }])}>Add ingredient</button>}
      <SubmitButton loading={busy} label={plan ? 'Queue drawing' : 'Record mix and issue stock'} />
      <button type="button" className={secondary} disabled={busy} onClick={onClose}>Cancel</button>
    </div>
  </form>;
}

export default function ProductionWorkPage() {
  const { can } = useAuthz();
  const { list } = useWarehouses({ minimal: false, enabled: can('warehouses:read') });
  const [selectedFamily, setFamily] = useState('');
  const [cursor, setCursor] = useState('');
  const [date, setDate] = useState('');
  const [editor, setEditor] = useState(null);
  const [savedId, setSavedId] = useState(null);
  const [voiding, setVoiding] = useState(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidError, setVoidError] = useState('');
  const [voidBusy, setVoidBusy] = useState(false);
  const canReadBoardWork = ['board:orders:read', 'board:mixing:read', 'board:reports:read'].some(can);
  const familyOptions = families.filter(option => option.value === 'BOARD' ? canReadBoardWork : can('production:read'));
  const family = familyOptions.some(option => option.value === selectedFamily) ? selectedFamily : familyOptions[0]?.value;
  const board = family === 'BOARD';
  const canReadOrders = board ? can('board:orders:read') : can('production:read');
  const canReadReport = board && can('board:reports:read');
  const canReadMixing = board && can('board:mixing:read');
  const q = new URLSearchParams({ family, ...(cursor && { cursor }) });
  const work = useSalesData(family && canReadOrders ? `${base}/orders/sales-work?${q}` : null);
  const reportQuery = new URLSearchParams({ ...(date && { date }), ...(!canReadReport && { view: 'mixing' }) });
  const report = useSalesData(canReadReport || canReadMixing ? `${base}/board-work/day?${reportQuery}` : null);
  const warehouses = list.filter(row => !row.status || row.status === 'active').map(row => ({ value: row._id, label: row.name || row.code }));
  const canPlan = board && can('board:plans:create') && can('warehouses:read');
  const canRecordMix = canReadMixing && can('board:mixing:create') && can('warehouses:read');
  async function voidMix(event) {
    event.preventDefault();
    setVoidBusy(true);
    setVoidError('');
    try {
      await apiClient.delete(`${base}/board-work/mixes/${voiding}`, { data: { reason: voidReason } });
      setVoiding(null);
      await report.mutate();
    } catch (error) {
      setVoidError(getApiErrorMessage(error));
    } finally {
      setVoidBusy(false);
    }
  }
  const tasks = (work.data?.orders || []).flatMap(order => order.lines.filter(line => line.fulfillmentStatus !== 'AVAILABLE')
    .map(line => ({ order, line }))).sort((a, b) => (a.line.productionOrder?.priority ?? 2) - (b.line.productionOrder?.priority ?? 2)
      || (a.order.requestedDispatchDate || '9999').localeCompare(b.order.requestedDispatchDate || '9999'));
  if (!family) return <StatusNotice severity="error">Production work access is required.</StatusNotice>;
  return <div className="space-y-4">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-xl font-semibold">Production work</h1>
        <p className="text-sm text-secondary-text">Pending sales work by product family and priority.</p></div>
      <div className="flex gap-2">
        <button className={secondary} onClick={() => { work.mutate(); report.mutate(); }}>Refresh</button>
        {canRecordMix && !editor && <button className={secondary} onClick={() => setEditor({ kind: 'mix' })}>Record Board mix</button>}
      </div>
    </header>
    <div className="max-w-xs">
      <AdaptiveSelectInput label="Product family" name="family" value={family} options={familyOptions}
        onChange={event => { if (event.target.value) setFamily(event.target.value); setCursor(''); setEditor(null); }} />
    </div>
    {editor && <BoardWorkForm key={editor.plan?.order._id || 'mix'} plan={editor.plan} warehouses={warehouses}
      onClose={() => setEditor(null)} onSaved={id => { setEditor(null); setSavedId(id); work.mutate(); report.mutate(); }} />}
    {savedId && <StatusNotice>Board plan saved. {can('board:plans:read') && <Link className="underline" href={`/manufacturing/orders/${savedId}`}>Open production plan</Link>}</StatusNotice>}
    {work.message && <StatusNotice severity="error">{work.message}</StatusNotice>}
    {work.data && !tasks.length && <StatusNotice>No pending tasks on this page.</StatusNotice>}
    {tasks.map(({ order, line }) => <article key={`${order._id}:${line.lineIndex}`} className={`${panel} flex flex-wrap justify-between gap-3`}>
      <div>
        <p className="text-sm text-secondary-text">{order.number}{order.requestedDispatchDate && ` · Due ${formatDate(order.requestedDispatchDate)}`}</p>
        <h2 className="font-semibold">{formatDisplayName(line.name)} · {line.sku}</h2>
        <p>{line.quantity} {line.baseUom}{line.packingLabel && ` · ${line.packingLabel}`}</p>
        {line.suggestedQuantity > 0 && <p className="text-sm">{line.suggestedQuantity} {line.baseUom} still to plan</p>}
        {Object.entries(line.productionOrder?.stageQuantities || {}).map(([stage, count]) => (
          <p key={stage} className="text-sm text-secondary-text">{stageLabels[stage]} · {count} {line.baseUom}</p>
        ))}
        {line.productionOrder?.packedQuantity > 0 && <p className="text-sm text-secondary-text">Packed · {line.productionOrder.packedQuantity} {line.baseUom}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <FulfillmentStatus status={line.fulfillmentStatus} />
        <ProductionStatus status={line.productionOrder?.status} />
        {line.productionOrder && can('board:plans:read') && <Link className={secondary} href={`/manufacturing/orders/${line.productionOrder._id}`}>
          {priorities.find(row => Number(row.value) === line.productionOrder.priority)?.label || 'Normal'} · {line.productionOrder.orderNo}
        </Link>}
        {canPlan && line.canPlan && <button type="button" className={secondary}
          onClick={() => setEditor({ plan: { order, line } })}>Plan drawing</button>}
      </div>
    </article>)}
    {(cursor || work.data?.nextCursor) && <div className="flex gap-2">
      {cursor && <button className={secondary} onClick={() => setCursor('')}>First page</button>}
      {work.data?.nextCursor && <button className={secondary} onClick={() => setCursor(work.data.nextCursor)}>Next page</button>}
    </div>}
    {(canReadReport || canReadMixing) && <section className={`${panel} space-y-3`}>
      <h2 className="font-semibold">{canReadReport ? 'Board work by day' : 'Board mixing history'}</h2>
      <CustomInput label="Factory date" type="date" value={date || report.data?.date || ''} parent_className="max-w-xs mb-0"
        onChange={event => setDate(event.target.value)} />
      {report.message && <StatusNotice severity="error">{report.message}</StatusNotice>}
      {report.data && <>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {reportFields.filter(([field]) => canReadReport || field === 'mixes').map(([field, label]) => <div key={field}><dt className="text-sm text-secondary-text">{label}</dt>
            <dd className="text-xl font-semibold">{report.data.totals[field]}</dd></div>)}
        </dl>
        {!!report.data.ingredients.length && <div><h3 className="font-medium">Ingredients issued</h3>
          <ul>{report.data.ingredients.map(row => <li key={row.item?._id || row.item}>{row.item?.name || row.item?.sku} · {row.quantity} {row.uom}</li>)}</ul>
        </div>}
        {!!report.data.transactions.length && <details>
          <summary className="cursor-pointer font-medium">Activity log</summary>
          <ul className="mt-2 divide-y divide-current/15">
            {report.data.transactions.map(row => <li key={row._id} className="py-2 text-sm">
              <p>{activityLabels[row.referenceType]} · {row.transactionNo}</p>
              <p className="text-secondary-text">{new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', timeStyle: 'short' }).format(new Date(row.effectiveAt))}
                {row.createdBy?.fullName && ` · ${row.createdBy.fullName}`}</p>
              {row.referenceType === 'BOARD_MIX' && can('board:mixing:delete') && (
                voiding === row._id ? <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={voidMix}>
                  <CustomInput label="Reason for voiding" name="voidReason" parent_className="mb-0 max-w-sm" required
                    maxLength={500} value={voidReason} onChange={event => setVoidReason(event.target.value)} />
                  <SubmitButton label="Void and restore ingredients" loading={voidBusy} disabled={!voidReason.trim()} />
                  <button className={secondary} type="button" disabled={voidBusy} onClick={() => setVoiding(null)}>Keep mix</button>
                  {voidError && <StatusNotice severity="error">{voidError}</StatusNotice>}
                </form> : <button className="btn-border mt-2 text-red-600 dark:text-red-300" type="button"
                  onClick={() => { setVoiding(row._id); setVoidReason(''); setVoidError(''); }}>Void mix</button>
              )}
            </li>)}
          </ul>
        </details>}
      </>}
    </section>}
  </div>;
}

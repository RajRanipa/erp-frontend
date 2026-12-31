'use client';

import { useEffect, useRef, useState } from 'react';
import CustomInput from '@/Components/inputs/CustomInput';
import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';
import ItemSelectInput, { ItemPickerOption, itemPickerOption } from '@/Components/inputs/ItemSelectInput';
import SubmitButton from '@/Components/buttons/SubmitButton';
import StatusNotice from '@/Components/StatusNotice';
import { Toast } from '@/Components/toast';
import { axiosInstance, getApiErrorMessage } from '@/lib/axiosInstance';
import { mixingWeight, operationRequestKey } from '../lib/mixing';

const newInput = () => ({ key: operationRequestKey('input'), lot: '', quantity: '' });
const attribute = (item, code) => item?.attributes?.find(row => row.code === code)?.normalizedValue;
const renderLot = option => (
  <ItemPickerOption option={option}><span className="text-xs">{option.details}</span></ItemPickerOption>
);

async function loadLotPage(sourceFamily, temperature, afterBalanceId, signal) {
  const qualityStatus = sourceFamily === 'BLANKET' ? 'REJECTED' : 'AVAILABLE';
  const limit = 100;
  const { data } = await axiosInstance.get('/api/inventory/stock', {
    signal,
    params: { view: 'chopping-lots', positiveOnly: 'true', familyCode: sourceFamily,
      qualityStatus, temperature, afterBalanceId, limit },
  });
  const lots = data.filter(row =>
    row.itemId?.familyId?.code === sourceFamily && row.qualityStatus === qualityStatus
    && (!temperature || String(attribute(row.itemId, 'classification_temperature')) === String(temperature))
    && (sourceFamily === 'BLANKET' ? row.processStatus === 'REJECTED' : ['PACKED', 'AVAILABLE'].includes(row.processStatus))
    && (sourceFamily !== 'CHOPPED_FIBRE' || attribute(row.itemId, 'chopping_grade') === 'normal'),
  ).map(row => {
    const max = sourceFamily === 'BLANKET' ? row.onHand - (row.reserved || 0) : row.available;
    const option = itemPickerOption(row.itemId);
    const details = [row.lotId?.lotNo, row.warehouseId?.name, row.bin, max + ' ' + row.itemId.baseUom].filter(Boolean).join(' · ');
    return { ...option, value: row._id, label: option.label + ' · ' + row.lotId?.lotNo,
      details, searchText: option.searchText + ' ' + details, row, max };
  }).filter(option => option.max > 0);
  const next = data.length === limit && data.meta?.hasMore !== false ? data.at(-1)._id : null;
  return { lots, next };
}

export default function ChoppingStockForm({ pendingBatch, onPosted }) {
  const [inputs, setInputs] = useState(() => [newInput()]);
  const [outputItem, setOutputItem] = useState('');
  const [warehouse, setWarehouse] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [outputKg, setOutputKg] = useState('');
  const [lotNumber, setLotNumber] = useState('');
  const [options, setOptions] = useState(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [receipt, setReceipt] = useState('');
  const [saving, setSaving] = useState(false);
  const posting = useRef(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const sourceFamily = pendingBatch ? (pendingBatch.sourceType === 'ET' ? 'ET' : 'BLANKET') : 'CHOPPED_FIBRE';
  const temperature = pendingBatch?.grade;
  const outputGrade = pendingBatch ? 'normal' : 'double';
  const batchNo = pendingBatch?.batchNo ?? batchNumber.trim();
  const measuredKg = pendingBatch?.outputWeightKg ?? Number(outputKg);

  useEffect(() => {
    const controller = new AbortController();
    const config = { signal: controller.signal };
    setError('');
    setOptions(null);
    Promise.all([
      loadLotPage(sourceFamily, temperature, undefined, controller.signal),
      axiosInstance.get('/api/item-master/items/options', { ...config, params: { familyCode: 'CHOPPED_FIBRE', view: 'picker' } }),
      axiosInstance.get('/api/warehouses', { ...config, params: { select: '_id,name', limit: 100 } }),
    ]).then(([stock, items, places]) => {
      if (controller.signal.aborted) return;
      const outputs = items.data.filter(item => attribute(item, 'chopping_grade') === outputGrade
        && (!temperature || String(attribute(item, 'classification_temperature')) === String(temperature)));
      const warehouses = Array.isArray(places.data) ? places.data : places.data?.warehouses || [];
      setOptions({ ...stock, outputs, warehouses });
    }).catch(cause => {
      if (!controller.signal.aborted) setError(getApiErrorMessage(cause, 'Unable to load chopping stock.'));
    });
    return () => controller.abort();
  }, [sourceFamily, temperature, outputGrade, refresh]);

  async function loadMoreLots() {
    if (!options?.next || loadingMore) return;
    const cursor = options.next;
    setLoadingMore(true);
    try {
      const page = await loadLotPage(sourceFamily, temperature, cursor);
      setOptions(current => {
        if (current?.next !== cursor) return current;
        return { ...current, lots: [...current.lots, ...page.lots], next: page.next };
      });
    } catch (cause) {
      Toast.error(getApiErrorMessage(cause, 'Unable to load the next stock lots.'));
    } finally {
      setLoadingMore(false);
    }
  }

  function changeInput(index, patch) {
    setInputs(current => current.map((row, i) => index === i ? { ...row, ...patch } : row));
  }

  const outputItemId = outputItem || (options?.outputs.length === 1 ? options.outputs[0].value : '');
  const outputWarehouseId = warehouse || (options?.warehouses.length === 1 ? options.warehouses[0]._id : '');

  async function post(event) {
    event.preventDefault();
    if (posting.current || !options) return;
    const stockInputs = inputs.map(entry => {
      const choice = options.lots.find(option => option.value === entry.lot);
      const quantity = Number(entry.quantity);
      if (!choice || !Number.isFinite(quantity) || quantity <= 0 || quantity > choice.max) return null;
      const { row } = choice;
      return { itemId: row.itemId._id, warehouseId: row.warehouseId._id, bin: row.bin,
        lotNo: row.lotId.lotNo, qualityStatus: row.qualityStatus, processStatus: row.processStatus, quantity };
    });
    if (!batchNo || !outputItemId || !outputWarehouseId || !Number.isFinite(measuredKg) || measuredKg <= 0
      || !stockInputs.length || stockInputs.some(row => !row)) {
      Toast.error('Choose available stock and enter a valid quantity for each lot.');
      return;
    }
    posting.current = true;
    setSaving(true);
    try {
      const { data } = await axiosInstance.post('/api/manufacturing/chopping-batches', {
        batchNo, inputs: stockInputs, outputQuantity: measuredKg, outputItemId, outputWarehouseId,
        ...(pendingBatch && { reconcileBatchId: pendingBatch._id }),
        ...(lotNumber.trim() && { outputLotNo: lotNumber.trim() }),
      }, { headers: { 'Idempotency-Key': 'chopping-batch:' + batchNo } });
      Toast.success(pendingBatch ? 'Chopping stock reconciled' : 'Second chopping posted');
      if (onPosted) onPosted(data);
      else {
        const metrics = data?.transaction?.processMetrics;
        setReceipt([batchNo, mixingWeight(measuredKg) + ' produced', metrics?.yieldPercent != null && metrics.yieldPercent + '% yield']
          .filter(Boolean).join(' · '));
        setInputs([newInput()]);
        setOutputItem(''); setWarehouse(''); setBatchNumber(''); setOutputKg(''); setLotNumber('');
        setRefresh(value => value + 1);
      }
    } catch (cause) {
      Toast.error(getApiErrorMessage(cause, 'Unable to post chopping stock.'));
    } finally {
      posting.current = false;
      setSaving(false);
    }
  }

  return <form onSubmit={post} className="space-y-4">
    {pendingBatch ? <div>
      <h2 className="font-semibold">Reconcile {batchNo}</h2>
      <p className="text-sm text-secondary-text">{sourceFamily === 'ET' ? 'ET' : 'NC roll'} · {temperature} °C · {mixingWeight(measuredKg)} after chopping</p>
    </div> : <h1 className="text-xl font-semibold">Second chopping</h1>}
    {error && <StatusNotice severity="error">{error} <button type="button" className="underline" onClick={() => setRefresh(value => value + 1)}>Retry</button></StatusNotice>}
    {!options && !error && <p role="status">Loading stock…</p>}
    {options && <fieldset disabled={saving} className="space-y-4">
      {inputs.map((entry, index) => {
        const selected = options.lots.find(row => row.value === entry.lot);
        return <div key={entry.key} className="grid gap-x-4 rounded-xl border border-color-100 p-4 sm:grid-cols-[2fr_1fr_auto]">
          <AdaptiveSelectInput force explicitSelection name={'chopLot-' + index} label={'Source lot ' + (index + 1)}
            value={entry.lot} options={options.lots.filter(option => !inputs.some((other, i) => index !== i && other.lot === option.value))}
            renderOption={renderLot} emptyMessage="No matching stock lots"
            onChange={event => changeInput(index, { lot: event.target.value, quantity: '' })} required />
          <CustomInput type="number" name={'chopIssue-' + index}
            label={selected ? 'Quantity issued (' + selected.row.itemId.baseUom + ')' : 'Quantity issued'}
            min={sourceFamily === 'BLANKET' ? '1' : '0.000001'} max={selected?.max} step={sourceFamily === 'BLANKET' ? '1' : '0.000001'}
            value={entry.quantity} onChange={event => changeInput(index, { quantity: event.target.value })} required />
          {inputs.length > 1 && <button type="button" className="btn-border self-center" onClick={() => setInputs(current => current.filter(row => row.key !== entry.key))}>Remove</button>}
        </div>;
      })}
      {options.next && <button type="button" className="btn-border mr-2" disabled={loadingMore} onClick={loadMoreLots}>
        {loadingMore ? 'Loading more lots…' : 'Load more stock lots'}
      </button>}
      <button type="button" className="btn-border" disabled={inputs.some(input => !input.lot) || inputs.length >= options.lots.length}
        onClick={() => setInputs(current => [...current, newInput()])}>Add source lot</button>
      <div className="grid gap-x-4 rounded-xl border border-color-100 p-4 sm:grid-cols-2">
        {!pendingBatch && <CustomInput name="chopBatch" label="Batch number" value={batchNumber} onChange={event => setBatchNumber(event.target.value)} required />}
        <ItemSelectInput name="chopOutput" label={pendingBatch ? 'Normal chopped fibre' : 'Double chopped fibre'} items={options.outputs}
          value={outputItemId} onChange={event => setOutputItem(event.target.value)} required />
        <AdaptiveSelectInput name="chopWarehouse" label="Output warehouse" value={outputWarehouseId}
          options={options.warehouses.map(row => ({ value: row._id, label: row.name }))}
          onChange={event => setWarehouse(event.target.value)} required />
        {!pendingBatch && <CustomInput name="chopWeight" label="Weight after second chopping (kg)" type="number"
          min="0.000001" step="0.000001" value={outputKg} onChange={event => setOutputKg(event.target.value)} required />}
        <CustomInput name="chopOutputLot" label="Output lot number (optional)" value={lotNumber} onChange={event => setLotNumber(event.target.value)} />
      </div>
      <SubmitButton label={pendingBatch ? 'Reconcile stock' : 'Post second chopping'} loading={saving} />
    </fieldset>}
    {receipt && <StatusNotice>{receipt}</StatusNotice>}
  </form>;
}

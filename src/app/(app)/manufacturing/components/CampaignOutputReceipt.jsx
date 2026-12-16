'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';
import CustomInput from '@/Components/inputs/CustomInput';
import ItemSelectInput from '@/Components/inputs/ItemSelectInput';
import SelectInput from '@/Components/inputs/SelectInput';
import SubmitButton from '@/Components/buttons/SubmitButton';
import Dialog from '@/Components/Dialog';
import StatusNotice from '@/Components/StatusNotice';
import { axiosInstance, getApiErrorMessage } from '@/lib/axiosInstance';
import { recordCampaignOutput, searchCampaignOperatorOutput } from '../lib/manufacturingApi';
import { factoryDateTime, MIXING_GRADES, operationRequestKey } from '../lib/mixing';

const outputTypes = [
  { value: 'BULK', label: 'Bulk fibre' },
  { value: 'ET', label: 'ET' },
  { value: 'NC', label: 'NC rejected rolls' },
  { value: 'MODULE_STRIP', label: 'Module strips' },
];
const mixedGrade = { value: 'INTERMEDIATE', label: 'Intermediate · stock as 1425 °C' };
const stripRoutes = [
  { value: 'DIRECT_WIP', label: 'Direct to Module order' },
  { value: 'STOCK', label: 'Store packed strips' },
];
const idOf = value => String(value?._id ?? value?.itemId ?? value ?? '');

export default function CampaignOutputReceipt({ campaignId, warehouses, stripPackagingItems, onClose, onSaved }) {
  const pending = useRef(null);
  const [outputType, setOutputType] = useState('');
  const [grade, setGrade] = useState('');
  const [item, setItem] = useState(null);
  const [pickedWarehouse, setPickedWarehouse] = useState('');
  const [stripDisposition, setStripDisposition] = useState('');
  const [orderResult, setOrderResult] = useState(null);
  const [productionOrderId, setProductionOrderId] = useState('');
  const [packagingItem, setPackagingItem] = useState(null);
  const [packagingQuantity, setPackagingQuantity] = useState('');
  const [packagingWarehouseId, setPackagingWarehouseId] = useState('');
  const [count, setCount] = useState('');
  const [weight, setWeight] = useState('');
  const [reference, setReference] = useState('');
  const [at, setAt] = useState(() => {
    const { date, time } = factoryDateTime(Date.now());
    return `${date}T${time}`;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const isStrip = outputType === 'MODULE_STRIP';
  const canRouteStrip = isStrip && Array.isArray(stripPackagingItems);
  const directStrip = canRouteStrip && stripDisposition === 'DIRECT_WIP';
  const stockedStrip = canRouteStrip && stripDisposition === 'STOCK';
  const baseUom = item?.baseUom;
  const selectedId = item?._id || item?.itemId;
  const moduleOrders = (orderResult?.orders || []).filter(order => order.materials?.some(material => (
    material.stage === 'RELEASE' && idOf(material.itemId) === String(selectedId)
  )));
  const targetOrder = moduleOrders.find(order => idOf(order) === productionOrderId);
  const warehouseId = directStrip ? idOf(targetOrder?.sourceWarehouseId)
    : pickedWarehouse || (warehouses.length === 1 ? idOf(warehouses[0]) : '');
  const warehouseOptions = warehouses.map(row => ({ value: idOf(row), label: row.name }));
  const receivesByWeight = baseUom === 'kg' || outputType === 'ET';
  const searchItems = useCallback(async ({ search }, signal) => {
    if (!outputType || !grade) return { data: [] };
    const expectedFamily = outputType === 'NC' ? 'BLANKET' : outputType;
    const expectedGrade = grade === mixedGrade.value ? '1425' : grade;
    const items = await searchCampaignOperatorOutput(campaignId, { search, familyCode: expectedFamily, grade: expectedGrade }, signal);
    return { data: items.filter(row => row.type === expectedFamily && String(row.grade) === expectedGrade)
      .map(row => ({ ...row, baseUom: row.baseUom || row.uom, grade: null })) };
  }, [campaignId, grade, outputType]);

  useEffect(() => {
    if (!directStrip || !selectedId) return;
    const controller = new AbortController();
    axiosInstance.get('/api/manufacturing/orders', {
      params: { outputFamilyCode: 'MODULE', status: 'DRAFT' },
      signal: controller.signal,
      skipGlobalLoading: true,
    }).then(({ data }) => {
      if (!controller.signal.aborted) setOrderResult({ itemId: selectedId, orders: data || [] });
    }).catch(error => {
      if (!controller.signal.aborted) setOrderResult({ itemId: selectedId, error: getApiErrorMessage(error, 'Unable to load draft Module orders.') });
    });
    return () => controller.abort();
  }, [directStrip, selectedId]);

  function selectStripRoute(value) {
    setStripDisposition(value);
    setProductionOrderId('');
    setOrderResult(null);
    setPackagingItem(null);
    setPackagingQuantity('');
  }

  function resetOutputItem(next) {
    if (idOf(next) === String(selectedId || '')) return;
    setItem(next);
    setProductionOrderId('');
    setOrderResult(null);
  }

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    const payload = {
      type: 'OUTPUT', outputType, grade, itemId: selectedId, warehouseId,
      weightKg: Number(weight), reference: reference.trim(), at: `${at}+05:30`,
      ...(receivesByWeight ? {} : { quantity: Number(count) }),
      ...(canRouteStrip ? { stripDisposition } : {}),
      ...(directStrip ? { productionOrderId } : {}),
      ...(stockedStrip ? {
        packagingItemId: idOf(packagingItem),
        packagingQuantity: Number(packagingQuantity),
        packagingWarehouseId: packagingWarehouseId || warehouseId,
      } : {}),
    };
    if (!payload.itemId || !warehouseId || !payload.reference || !at || !(payload.weightKg >= 0.000001)
      || (!receivesByWeight && (!Number.isSafeInteger(payload.quantity) || payload.quantity < 1))) {
      setError('Choose an item and warehouse, then enter its quantity, weight, and production reference.');
      return;
    }
    if (canRouteStrip && (!stripDisposition || (directStrip && !targetOrder))) {
      setError('Choose where these Module Strips will go.');
      return;
    }
    if (stockedStrip && (!payload.packagingItemId || !(payload.packagingQuantity >= 0.000001))) {
      setError('Choose the plastic bag item and enter the quantity used.');
      return;
    }
    const fingerprint = JSON.stringify(payload);
    if (pending.current?.fingerprint !== fingerprint) pending.current = { fingerprint, key: operationRequestKey('manual-output') };
    setError('');
    setSaving(true);
    try {
      onSaved(await recordCampaignOutput(campaignId, payload, pending.current.key));
    } catch (cause) {
      setError(getApiErrorMessage(cause, 'Unable to receive this output into stock.'));
    } finally {
      setSaving(false);
    }
  }

  return <Dialog open onClose={saving ? undefined : onClose} closeOnEsc={!saving} closeOnOverlay={!saving}
    title="Receive manual production" side="center" size="lg">
    <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-secondary-text">Use this for output weighed separately from the gateway.</p>
      <fieldset disabled={saving} className="space-y-4">
        <div className="grid gap-x-3 sm:grid-cols-2">
          <SelectInput label="Output" name="outputType" value={outputType} options={outputTypes} required
            onChange={event => { setOutputType(event.target.value); resetOutputItem(null); selectStripRoute(''); setGrade(''); setCount(''); }} parent_className="mb-0" />
          <SelectInput label="Production grade" name="outputGrade" value={grade} required
            options={outputType === 'BULK' ? [...MIXING_GRADES, mixedGrade] : MIXING_GRADES}
            onChange={event => { setGrade(event.target.value); resetOutputItem(null); setCount(''); }} parent_className="mb-0" />
        </div>
        <ItemSelectInput key={`${outputType}:${grade}`} label="Stock item" name="outputItem" value={selectedId || ''} selectedItem={item}
          onItemChange={resetOutputItem} searchItems={searchItems} disabled={!outputType || !grade} required
          inlineDropdown parent_className="mb-0" />
        {canRouteStrip && <AdaptiveSelectInput label="Module Strip destination" name="stripDisposition" value={stripDisposition}
          options={stripRoutes} onChange={event => selectStripRoute(event.target.value)} parent_className="mb-0" required />}
        {isStrip && !canRouteStrip && <StatusNotice>This connection supports basic stock receipts. Module handoff and packaging require the updated ERP API.</StatusNotice>}
        <div className="grid gap-x-3 sm:grid-cols-2">
          {directStrip ? <AdaptiveSelectInput label="Draft Module order" name="moduleOrder" value={productionOrderId} required
            options={moduleOrders.map(order => ({ value: idOf(order), label: `${order.orderNo} · ${order.outputItemId?.name || 'Module'}` }))}
            disabled={!selectedId || orderResult?.itemId !== selectedId}
            onChange={event => setProductionOrderId(event.target.value)} parent_className="mb-0" />
            : <AdaptiveSelectInput label="Receiving warehouse" name="outputWarehouse" value={warehouseId} required
              options={warehouseOptions} onChange={event => setPickedWarehouse(event.target.value)} parent_className="mb-0" />}
          <CustomInput label="Production date and time (IST)" name="outputAt" type="datetime-local" value={at}
            onChange={event => setAt(event.target.value)} parent_className="mb-0" required />
        </div>
        {directStrip && selectedId && orderResult?.itemId === selectedId && (
          orderResult.error ? <StatusNotice severity="error">{orderResult.error}</StatusNotice>
            : !moduleOrders.length ? <StatusNotice>Create a draft Module order whose BOM uses this strip before recording the handoff.</StatusNotice>
              : targetOrder ? <p className="text-sm text-secondary-text">Held for {targetOrder.orderNo} in {targetOrder.sourceWarehouseId?.name} until the order is released.</p> : null
        )}
        {stockedStrip && <div className="space-y-3">
          {stripPackagingItems.length ? <>
            <ItemSelectInput name="stripPlasticBag" label="Plastic bag item" value={idOf(packagingItem)} selectedItem={packagingItem}
              items={stripPackagingItems} onItemChange={value => { setPackagingItem(value); setPackagingQuantity(''); }}
              inlineDropdown parent_className="mb-0" required />
            <div className="grid gap-x-3 sm:grid-cols-2">
              <CustomInput label={packagingItem ? `Bags used (${packagingItem.baseUom || packagingItem.uom})` : 'Plastic used'} name="stripPackagingQuantity"
                type="number" min="0.000001" step="any" value={packagingQuantity}
                onChange={event => setPackagingQuantity(event.target.value)} parent_className="mb-0" required />
              <AdaptiveSelectInput label="Packaging warehouse" name="stripPackagingWarehouse" value={packagingWarehouseId || warehouseId}
                options={warehouseOptions} onChange={event => setPackagingWarehouseId(event.target.value)} parent_className="mb-0" required />
            </div>
          </> : <StatusNotice>Activate a stocked Plastic Bag item before receiving packed strips.</StatusNotice>}
        </div>}
        <div className="grid gap-x-3 sm:grid-cols-2">
          {!receivesByWeight && <CustomInput label={baseUom ? `Quantity (${baseUom})` : 'Quantity'} name="outputCount" type="number" min="1" step="1" value={count}
            onChange={event => setCount(event.target.value)} parent_className="mb-0" required />}
          <CustomInput label="Actual weight (kg)" name="outputWeight" type="number" min="0.000001" step="0.000001" value={weight}
            onChange={event => setWeight(event.target.value)} parent_className="mb-0" required />
        </div>
        <CustomInput label="Production reference" name="outputReference" value={reference} required maxLength={120}
          onChange={event => setReference(event.target.value)} parent_className="mb-0" />
        {outputType === 'NC' && <p className="text-sm text-secondary-text">NC rolls go to rejected stock for chopping.</p>}
      </fieldset>
      {error && <p className="text-sm text-error" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <SubmitButton label={directStrip ? 'Record Module handoff' : 'Receive into stock'} loading={saving}
          disabled={!warehouseId || !selectedId || (canRouteStrip && !stripDisposition) || (stockedStrip && !packagingItem)} />
        <button type="button" className="btn-border" disabled={saving} onClick={onClose}>Cancel</button>
      </div>
    </form>
  </Dialog>;
}

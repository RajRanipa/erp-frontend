'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import CustomInput from '@/Components/inputs/CustomInput';
import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';
import ItemSelectInput, { ItemPickerOption, itemPickerOption } from '@/Components/inputs/ItemSelectInput';
import SubmitButton from '@/Components/buttons/SubmitButton';
import { Toast } from '@/Components/toast';
import StatusNotice from '@/Components/StatusNotice';
import { useWarehouses } from '@/hooks/useWarehouses';
import { axiosInstance, getApiErrorMessage } from '@/lib/axiosInstance';
import { mixingWeight, operationRequestKey } from '../lib/mixing';

const emptyInput = () => ({ key: operationRequestKey('stock-input'), sourceKey: '', quantity: '' });

const renderStockSource = option => (
  <ItemPickerOption option={option} label={option.itemName}>
    <div className="text-xs text-secondary-text">{option.stockDetails}</div>
  </ItemPickerOption>
);

export default function ChoppingBatchPage() {
  const { list: warehouses } = useWarehouses();
  const [sources, setSources] = useState([]);
  const [inputs, setInputs] = useState([emptyInput()]);
  const [serialInput, setSerialInput] = useState('');
  const [rolls, setRolls] = useState([]);
  const [lookingUpRoll, setLookingUpRoll] = useState(false);
  const [scanError, setScanError] = useState('');
  const requestPending = useRef(false);
  const submission = useRef(null);
  const [form, setForm] = useState({
    batchNo: '',
    outputItemId: '',
    outputWarehouseId: '',
    outputQuantity: '',
    outputLotNo: '',
  });
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);

  const load = useCallback(async () => {
    try {
      const [stockResponse, setupResponse] = await Promise.all([
        axiosInstance.get('/api/inventory/stock', {
          params: { positiveOnly: 'true', limit: 200 },
        }),
        axiosInstance.get('/api/item-master/setup').catch(() => null),
      ]);
      const familyById = new Map(
        (setupResponse?.data?.families || []).map(family => [String(family._id), family]),
      );
      const stockFamily = row => row.itemId?.familyId?.code ? row.itemId.familyId
        : familyById.get(String(row.itemId?.familyId?._id || row.itemId?.familyId));
      const stockSources = (stockResponse.data || [])
        .filter(row => {
          const family = stockFamily(row)?.code;
          const regularInput = ['ET', 'CHOPPED_FIBRE'].includes(family)
            && row.qualityStatus === 'AVAILABLE'
            && ['AVAILABLE', 'PACKED'].includes(row.processStatus);
          const rejectedBlanket = family === 'BLANKET'
            && row.qualityStatus === 'REJECTED'
            && row.processStatus === 'REJECTED';
          return regularInput || rejectedBlanket;
        })
        .map(row => {
          const option = itemPickerOption({ ...row.itemId, familyId: stockFamily(row), baseUom: row.baseUom });
          const key = `lot:${row._id}`;
          const lotNo = row.lotId?.lotNo;
          const maxQuantity = row.qualityStatus === 'REJECTED' ? Number(row.onHand) - Number(row.reserved || 0) : row.available;
          const stockDetails = [lotNo, row.warehouseId?.name, `${maxQuantity} ${row.baseUom}`].filter(Boolean).join(' · ');
          return {
            ...option,
            key,
            value: key,
            label: [option.label, lotNo].filter(Boolean).join(' · '),
            itemName: option.label,
            stockDetails,
            searchText: `${option.searchText} ${stockDetails}`,
            itemId: row.itemId?._id,
            warehouseId: row.warehouseId?._id,
            bin: row.bin,
            lotNo,
            qualityStatus: row.qualityStatus,
            processStatus: row.processStatus,
            maxQuantity,
          };
        }).filter(source => source.maxQuantity > 0);
      setSources(stockSources);
    } catch (error) {
      Toast.error(error?.response?.data?.message || 'Unable to load chopping stock');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const updateInput = (index, patch) =>
    setInputs(current => current.map((row, rowIndex) =>
      rowIndex === index ? { ...row, ...patch } : row
    ));
  const sourceByKey = useMemo(
    () => new Map(sources.map(source => [source.key, source])),
    [sources],
  );

  async function addRoll() {
    if (requestPending.current) return;
    const serialNo = serialInput.trim();
    setScanError('');
    if (!/^\d{16}$/.test(serialNo)) {
      setScanError('Scan or enter the 16-digit serial on the NC roll.');
      return;
    }
    if (rolls.some(roll => roll.serialNo === serialNo)) {
      setScanError('This roll is already on the chopping batch.');
      return;
    }
    requestPending.current = true;
    setLookingUpRoll(true);
    try {
      const { data } = await axiosInstance.get(`/api/inventory/serials/${serialNo}/product`, { skipGlobalLoading: true });
      if (data.actions?.choppingSerialSupported !== true) {
        setScanError('Posting scanned rolls requires the updated ERP API.');
        return;
      }
      if (data.inventory?.qualityStatus !== 'REJECTED' || data.inventory?.state !== 'AVAILABLE'
        || data.lot?.qualityStatus !== 'REJECTED' || data.lot?.processStatus !== 'REJECTED'
        || data.lot?.status !== 'OPEN' || !data.item?._id || !data.lot?.warehouseId) {
        setScanError('This serial is not an available rejected roll.');
        return;
      }
      if (data.weightUom !== 'kg' || !(Number(data.weight) > 0)) {
        setScanError('This roll has no recorded weight in kg. Use the lot input for rolls recorded together.');
        return;
      }
      setRolls(current => [...current, data]);
      setInputs(current => current.filter(row => row.sourceKey || row.quantity));
      setSerialInput('');
    } catch (error) {
      setScanError(getApiErrorMessage(error, 'Unable to look up the roll.'));
    } finally {
      requestPending.current = false;
      setLookingUpRoll(false);
    }
  }

  const submit = async event => {
    event.preventDefault();
    if (requestPending.current) return;
    const materialInputs = inputs.map(row => {
      const source = sourceByKey.get(row.sourceKey);
      return {
        itemId: source?.itemId,
        warehouseId: source?.warehouseId,
        bin: source?.bin,
        lotNo: source?.lotNo,
        qualityStatus: source?.qualityStatus,
        processStatus: source?.processStatus,
        quantity: Number(row.quantity),
      };
    });
    const scannedInputs = rolls.map(roll => ({
      itemId: roll.item._id,
      warehouseId: roll.lot.warehouseId,
      lotNo: roll.lot.lotNo,
      bin: roll.lot.bin,
      qualityStatus: 'REJECTED',
      processStatus: 'REJECTED',
      quantity: 1,
      serialNos: [roll.serialNo],
    }));
    const payload = { ...form, outputQuantity: Number(form.outputQuantity), inputs: [...materialInputs, ...scannedInputs] };
    if (!payload.inputs.length || payload.inputs.some(row => !row.itemId || !Number.isFinite(row.quantity) || row.quantity <= 0)) {
      Toast.error('Add a scanned NC roll or enter a valid quantity from a stock lot.');
      return;
    }
    const fingerprint = JSON.stringify(payload);
    if (submission.current?.fingerprint !== fingerprint) submission.current = { fingerprint, key: operationRequestKey('chopping') };
    requestPending.current = true;
    setSaving(true);
    try {
      const response = await axiosInstance.post('/api/manufacturing/chopping-batches', payload, {
        headers: { 'Idempotency-Key': submission.current.key },
      });
      Toast.success(response?.api?.message || 'Chopping batch posted');
      setResult(response.data?.transaction?.processMetrics || null);
      setInputs([emptyInput()]);
      setRolls([]);
      setSerialInput('');
      setScanError('');
      setForm({
        batchNo: '',
        outputItemId: '',
        outputWarehouseId: '',
        outputQuantity: '',
        outputLotNo: '',
      });
      await load();
    } catch (error) {
      Toast.error(getApiErrorMessage(error, 'Unable to post chopping batch'));
    } finally {
      requestPending.current = false;
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Chopping Batch</h1>
        <p className="mt-1 text-sm text-secondary-text">
          ET and rejected Blanket may mix only when classification temperature matches.
          Double Chopped Fibre requires a separate second conversion.
        </p>
      </div>
      <section className="space-y-3 rounded-xl border border-white-100 p-5">
        <h2 className="font-semibold">Scanned NC rolls</h2>
        <div className="flex flex-wrap items-end gap-3">
          <CustomInput label="NC roll serial" name="choppingSerial" value={serialInput} inputMode="numeric" maxLength={16}
            placeholder="Scan or enter 16 digits" parent_className="mb-0 max-w-sm" disabled={saving}
            onChange={event => setSerialInput(event.target.value)} onKeyDown={event => {
              if (event.key === 'Enter') { event.preventDefault(); addRoll(); }
            }} />
          <SubmitButton type="button" label="Add scanned roll" loading={lookingUpRoll} disabled={saving || !serialInput.trim()} onClick={addRoll} />
        </div>
        {scanError && <StatusNotice severity="error">{scanError}</StatusNotice>}
        {rolls.length > 0 && <ul className="space-y-2 text-sm">
          {rolls.map(roll => <li key={roll.serialNo} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-color-100 px-3 py-2">
            <span>{roll.serialNo} · {roll.product.name} · {mixingWeight(roll.weight)} · {roll.lot.lotNo}</span>
            <button type="button" className="btn-border" disabled={saving} onClick={() => setRolls(current => current.filter(row => row.serialNo !== roll.serialNo))}>Remove roll</button>
          </li>)}
        </ul>}
      </section>
      <fieldset disabled={saving} className="space-y-5">
      <section className="space-y-3 rounded-xl border border-white-100 p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Stored inputs</h2>
          <button
            type="button"
            className="text-blue-500 hover:underline"
            disabled={inputs.some(row => !row.sourceKey || !(Number(row.quantity) > 0))}
            onClick={() => setInputs(current => [...current, emptyInput()])}
          >
            Add stock lot
          </button>
        </div>
        {inputs.map((row, index) => {
          const selected = sourceByKey.get(row.sourceKey);
          return (
            <div key={row.key} className="grid grid-cols-1 gap-x-4 rounded-lg border border-white-100 p-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]">
              <AdaptiveSelectInput
                force explicitSelection
                label={`Input ${index + 1}`}
                name={`chopInput-${index}`}
                placeholder="Select ET, a grouped NC lot or Chopped Fibre"
                value={row.sourceKey}
                onChange={event => {
                  updateInput(index, {
                    sourceKey: event.target.value,
                    quantity: '',
                  });
                }}
                options={sources}
                renderOption={renderStockSource}
                emptyMessage="No matching stock lots"
                required
              />
              <CustomInput
                label={`Quantity${selected ? ` (max ${selected.maxQuantity})` : ''}`}
                name={`chopQty-${index}`}
                type="number"
                min="0.000001"
                max={selected?.maxQuantity}
                step="any"
                value={row.quantity}
                onChange={event => updateInput(index, { quantity: event.target.value })}
                required
              />
              <button type="button" className="btn-border self-start md:mt-6" onClick={() => setInputs(current => current.filter(input => input.key !== row.key))}>Remove lot</button>
            </div>
          );
        })}
      </section>
      <section className="grid grid-cols-1 gap-x-4 rounded-xl border border-white-100 p-5 md:grid-cols-3">
        <CustomInput
          label="Chopping Batch Number"
          name="choppingBatchNo"
          value={form.batchNo}
          onChange={event => setForm(current => ({ ...current, batchNo: event.target.value }))}
          required
        />
        <ItemSelectInput
          label="Output Chopped Fibre"
          name="choppedOutput"
          placeholder="Search output grades"
          value={form.outputItemId}
          onChange={event => setForm(current => ({ ...current, outputItemId: event.target.value }))}
          filters={{ familyCode: 'CHOPPED_FIBRE' }}
          required
        />
        <AdaptiveSelectInput
          label="Output Warehouse"
          name="choppedWarehouse"
          placeholder="Select warehouse"
          value={form.outputWarehouseId}
          onChange={event => setForm(current => ({
            ...current,
            outputWarehouseId: event.target.value,
          }))}
          options={warehouses.map(warehouse => ({
            value: warehouse._id,
            label: `${warehouse.code || ''} · ${warehouse.name}`,
          }))}
          required
        />
        <CustomInput
          label="Measured Output Weight (kg)"
          name="choppedOutputQty"
          type="number"
          min="0.000001"
          step="any"
          value={form.outputQuantity}
          onChange={event => setForm(current => ({
            ...current,
            outputQuantity: event.target.value,
          }))}
          required
        />
        <CustomInput
          label="Output Lot Number"
          name="choppedOutputLot"
          value={form.outputLotNo}
          onChange={event => setForm(current => ({
            ...current,
            outputLotNo: event.target.value,
          }))}
        />
      </section>
      </fieldset>
      <SubmitButton loading={saving} disabled={lookingUpRoll || (!inputs.length && !rolls.length)} label="Post Chopping Conversion" />
      {result && (
        <section className="grid grid-cols-2 gap-3 rounded-xl border border-green-500/30 bg-green-500/10 p-4 md:grid-cols-4">
          {[
            ['Input weight', `${result.inputWeightKg} kg`],
            ['Output weight', `${result.outputWeightKg} kg`],
            ['Process loss', `${result.processLossKg} kg`],
            ['Yield', `${result.yieldPercent}%`],
          ].map(([label, value]) => (
            <div key={label}>
              <div className="text-xs text-secondary-text">{label}</div>
              <div className="mt-1 font-semibold">{value}</div>
            </div>
          ))}
        </section>
      )}
    </form>
  );
}

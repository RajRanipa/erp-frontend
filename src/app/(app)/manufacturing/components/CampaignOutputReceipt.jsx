'use client';

import { useCallback, useRef, useState } from 'react';
import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';
import CustomInput from '@/Components/inputs/CustomInput';
import ItemSelectInput from '@/Components/inputs/ItemSelectInput';
import SelectInput from '@/Components/inputs/SelectInput';
import SubmitButton from '@/Components/buttons/SubmitButton';
import Dialog from '@/Components/Dialog';
import { getApiErrorMessage } from '@/lib/axiosInstance';
import { recordCampaignOutput, searchCampaignOperatorOutput } from '../lib/manufacturingApi';
import { factoryDateTime, MIXING_GRADES, operationRequestKey } from '../lib/mixing';

const outputTypes = [
  { value: 'BULK', label: 'Bulk fibre' },
  { value: 'ET', label: 'ET' },
  { value: 'NC', label: 'NC rejected rolls' },
  { value: 'MODULE_STRIP', label: 'Module strips' },
];
const mixedGrade = { value: 'INTERMEDIATE', label: 'Intermediate · stock as 1425 °C' };

export default function CampaignOutputReceipt({ campaignId, warehouses, onClose, onSaved }) {
  const pending = useRef(null);
  const [outputType, setOutputType] = useState('');
  const [grade, setGrade] = useState('');
  const [item, setItem] = useState(null);
  const [pickedWarehouse, setPickedWarehouse] = useState('');
  const [count, setCount] = useState('');
  const [weight, setWeight] = useState('');
  const [reference, setReference] = useState('');
  const [at, setAt] = useState(() => {
    const { date, time } = factoryDateTime(Date.now());
    return `${date}T${time}`;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const warehouseId = pickedWarehouse || (warehouses.length === 1 ? String(warehouses[0]._id) : '');
  const baseUom = item?.baseUom;
  const selectedId = item?._id || item?.itemId;
  const receivesByWeight = baseUom === 'kg' || outputType === 'ET';
  const searchItems = useCallback(async ({ search }, signal) => {
    if (!outputType || !grade) return { data: [] };
    const expectedFamily = outputType === 'NC' ? 'BLANKET' : outputType;
    const expectedGrade = grade === mixedGrade.value ? '1425' : grade;
    const items = await searchCampaignOperatorOutput(campaignId, { search, familyCode: expectedFamily, grade: expectedGrade }, signal);
    return { data: items.filter(row => row.type === expectedFamily && String(row.grade) === expectedGrade)
      .map(row => ({ ...row, baseUom: row.baseUom || row.uom, grade: null })) };
  }, [campaignId, grade, outputType]);

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    const payload = {
      type: 'OUTPUT', outputType, grade, itemId: selectedId, warehouseId,
      weightKg: Number(weight), reference: reference.trim(), at: `${at}+05:30`,
      ...(receivesByWeight ? {} : { quantity: Number(count) }),
    };
    if (!payload.itemId || !warehouseId || !payload.reference || !at || payload.weightKg < 0.000001
      || (!receivesByWeight && (!Number.isSafeInteger(payload.quantity) || payload.quantity < 1))) {
      setError('Choose an item and warehouse, then enter its quantity, weight, and production reference.');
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
            onChange={event => { setOutputType(event.target.value); setItem(null); setGrade(''); setCount(''); }} parent_className="mb-0" />
          <SelectInput label="Production grade" name="outputGrade" value={grade} required
            options={outputType === 'BULK' ? [...MIXING_GRADES, mixedGrade] : MIXING_GRADES}
            onChange={event => { setGrade(event.target.value); setItem(null); setCount(''); }} parent_className="mb-0" />
        </div>
        <ItemSelectInput key={`${outputType}:${grade}`} label="Stock item" name="outputItem" value={selectedId || ''} selectedItem={item}
          onItemChange={setItem} searchItems={searchItems} disabled={!outputType || !grade} required
          inlineDropdown parent_className="mb-0" />
        <div className="grid gap-x-3 sm:grid-cols-2">
          <AdaptiveSelectInput label="Receiving warehouse" name="outputWarehouse" value={warehouseId} required
            options={warehouses.map(row => ({ value: String(row._id), label: row.name }))}
            onChange={event => setPickedWarehouse(event.target.value)} parent_className="mb-0" />
          <CustomInput label="Production date and time (IST)" name="outputAt" type="datetime-local" value={at}
            onChange={event => setAt(event.target.value)} parent_className="mb-0" required />
        </div>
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
        <SubmitButton label="Receive into stock" loading={saving} disabled={!warehouseId || !selectedId} />
        <button type="button" className="btn-border" disabled={saving} onClick={onClose}>Cancel</button>
      </div>
    </form>
  </Dialog>;
}

'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AddButton from '@/Components/buttons/AddButton';
import SubmitButton from '@/Components/buttons/SubmitButton';
import Dialog from '@/Components/Dialog';
import StatusNotice from '@/Components/StatusNotice';
import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';
import CustomInput from '@/Components/inputs/CustomInput';
import ItemSelectInput from '@/Components/inputs/ItemSelectInput';
import SelectInput from '@/Components/inputs/SelectInput';
import TextArea from '@/Components/inputs/TextArea';
import { getApiErrorMessage } from '@/lib/axiosInstance';
import { getMixingWarehouses, recordMixingBatch, searchMixingItems } from '../lib/manufacturingApi';
import { formatDateTime } from '../lib/formatters';
import { factoryDateTime, MIXING_GRADES, mixingWeight, operationDateError, operationRequestKey } from '../lib/mixing';

const materialRow = key => ({ key, item: null, weightKg: '' });
const itemId = item => item?._id || item?.itemId;
const itemGrade = item => String(item?.grade
  || item?.attributes?.find(attribute => attribute.code === 'classification_temperature')?.normalizedValue || '');
const matchesGrade = (item, grade) => !itemGrade(item) || itemGrade(item) === grade;
const MIN_MATERIAL_KG = 0.000001;
const completeMaterial = row => Boolean(itemId(row.item))
  && Number.isFinite(Number(row.weightKg)) && Number(row.weightKg) >= MIN_MATERIAL_KG;
export default function MixingBatchForm({ campaign, open, onClose, onSaved }) {
  const nextKey = useRef(1);
  const pending = useRef(null);
  const [grade, setGrade] = useState('');
  const [materials, setMaterials] = useState(() => [materialRow(0)]);
  const [now, setNow] = useState(Date.now);
  const [date, setDate] = useState(() => factoryDateTime(now).date);
  const [time, setTime] = useState('');
  const [note, setNote] = useState('');
  const [warehouses, setWarehouses] = useState(null);
  const [selectedWarehouse, setSelectedWarehouse] = useState('');
  const [warehouseError, setWarehouseError] = useState('');
  const [warehouseRetry, setWarehouseRetry] = useState(0);
  const [materialResult, setMaterialResult] = useState(null);
  const [materialRetry, setMaterialRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const completeMaterials = materials.every(completeMaterial);
  const shutdown = campaign.shutdownAt ? Date.parse(campaign.shutdownAt) : NaN;
  const campaignDate = campaign.startDate ? Date.parse(campaign.startDate) : NaN;
  const campaignStart = Number.isFinite(campaignDate) ? new Date(campaignDate).toISOString().slice(0, 10) : undefined;
  const latest = factoryDateTime(Number.isFinite(shutdown) ? Math.min(now, shutdown) : now);
  const warehouseId = selectedWarehouse || (warehouses?.length === 1 ? String(warehouses[0]._id) : '');
  const materialAvailability = materialResult?.grade === grade && materialResult.retry === materialRetry ? materialResult : null;
  const total = useMemo(() => materials.reduce((sum, row) => {
    const weight = Number(row.weightKg);
    return sum + (Number.isFinite(weight) && weight > 0 ? weight : 0);
  }, 0), [materials]);

  useEffect(() => {
    if (!open) return undefined;
    let timer;
    function refreshClock() {
      const time = Date.now();
      setNow(time);
      timer = setTimeout(refreshClock, 60_000 - time % 60_000);
    }
    refreshClock();
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    getMixingWarehouses(controller.signal).then(rows => {
      if (!controller.signal.aborted) setWarehouses(rows);
    }).catch(err => {
      if (!controller.signal.aborted) setWarehouseError(getApiErrorMessage(err, 'Unable to load material warehouses.'));
    });
    return () => controller.abort();
  }, [open, warehouseRetry]);

  const loadMaterials = useCallback(async (search, signal) => {
    const { data } = await searchMixingItems(search, signal, grade);
    return { data: data.filter(item => matchesGrade(item, grade)) };
  }, [grade]);

  useEffect(() => {
    if (!open || !grade) return undefined;
    const controller = new AbortController();
    loadMaterials(undefined, controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setMaterialResult({ grade, retry: materialRetry, items: data });
    }).catch(err => {
      if (!controller.signal.aborted) setMaterialResult({
        grade, retry: materialRetry, error: getApiErrorMessage(err, 'Unable to load mixing materials.'),
      });
    });
    return () => controller.abort();
  }, [open, grade, materialRetry, loadMaterials]);

  const initialMaterials = materialAvailability?.items;
  const searchItems = useCallback(({ search }, signal) => (
    search || !initialMaterials ? loadMaterials(search, signal) : { data: initialMaterials }
  ), [initialMaterials, loadMaterials]);

  function changeGrade(value) {
    setGrade(value);
    setMaterials(current => current.map(row => (
      matchesGrade(row.item, value) ? row : materialRow(row.key)
    )));
  }

  function updateMaterial(key, patch) {
    setMaterials(current => current.map(row => row.key === key ? { ...row, ...patch } : row));
  }

  function addMaterial() {
    if (!completeMaterials || materials.length >= 24) return;
    const row = materialRow(nextKey.current++);
    setMaterials(current => current.length < 24 && current.every(completeMaterial) ? [...current, row] : current);
  }

  async function save(event) {
    event.preventDefault();
    if (saving) return;
    setError('');
    const invalidTime = operationDateError(date, time, {
      minDate: campaignStart,
      maxAt: Number.isFinite(shutdown) ? Math.min(Date.now(), shutdown) : Date.now(),
    });
    if (invalidTime) {
      setError(invalidTime);
      return;
    }
    const campaignId = campaign._id;
    if (!MIXING_GRADES.some(option => option.value === grade)) {
      setError('Choose the mix grade.');
      return;
    }
    if (!warehouses?.some(warehouse => String(warehouse._id) === warehouseId)) {
      setError('Choose the warehouse that provided the materials.');
      return;
    }
    const rows = materials.map(row => ({ itemId: itemId(row.item), weightKg: Number(row.weightKg) }));
    if (!completeMaterials) {
      setError('Select a material and enter its actual weight for each row.');
      return;
    }
    if (new Set(rows.map(row => row.itemId)).size !== rows.length) {
      setError('Enter each material once. Combine its weights if needed.');
      return;
    }
    const payload = {
      campaignId,
      warehouseId,
      grade,
      materials: rows,
      date,
      ...(time ? { time } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    };
    const fingerprint = JSON.stringify(payload);
    if (pending.current?.fingerprint !== fingerprint) {
      pending.current = { fingerprint, key: operationRequestKey('mixing') };
    }
    setSaving(true);
    try {
      const batch = await recordMixingBatch(payload, pending.current.key);
      onSaved(batch);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to record the mixing batch.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : onClose}
      closeOnEsc={!saving}
      closeOnOverlay={!saving}
      title="Record mixing batch"
      side="center"
      size="lg"
      dialogHight="max-h-[78vh]"
    >
      <form onSubmit={save} className="space-y-4">
        <p className="text-sm text-secondary-text">Campaign: <span className="font-medium text-primary-text">{campaign.name}</span></p>
        <fieldset disabled={saving} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <CustomInput label="Mix date (IST)" name="mixingBatchDate" type="date" value={date}
              onChange={event => setDate(event.target.value)} min={campaignStart} max={latest.date}
              parent_className="mb-0" inlineError required autoFocus />
            <CustomInput label="Mix time (optional, IST)" name="mixingBatchTime" type="time" value={time}
              onChange={event => setTime(event.target.value)} max={date === latest.date ? latest.time : undefined}
              parent_className="mb-0" inlineError />
            <SelectInput label="Grade" name="mixingBatchGrade" placeholder="Choose the mix grade" value={grade}
              onChange={event => changeGrade(event.target.value)} options={MIXING_GRADES} parent_className="mb-0" required />
          </div>
          {Number.isFinite(shutdown) ? (
            <p className="text-xs text-secondary-text">Furnace shutdown was recorded on {formatDateTime(shutdown)} IST.</p>
          ) : null}
          <div className="space-y-1">
            <AdaptiveSelectInput label="Material warehouse" name="mixingWarehouse" value={warehouseId}
              options={(warehouses || []).map(warehouse => ({ value: String(warehouse._id), label: warehouse.name }))}
              onChange={event => setSelectedWarehouse(event.target.value)}
              disabled={!warehouses?.length} parent_className="mb-0" required
              placeholder={warehouses === null && !warehouseError ? 'Loading warehouses…' : 'Choose the warehouse that provided the materials'} />
            {warehouseError ? (
              <StatusNotice severity="error">
                <div className="flex flex-wrap items-center gap-2">
                  <span>{warehouseError}</span>
                  <button type="button" className="btn-border" onClick={() => {
                    setWarehouseError('');
                    setWarehouseRetry(value => value + 1);
                  }}>Retry</button>
                </div>
              </StatusNotice>
            ) : warehouses?.length === 0 ? (
              <StatusNotice>Add an active material warehouse before recording a mix.</StatusNotice>
            ) : <p className="text-sm text-secondary-text">Saving the batch issues these weights from this warehouse.</p>}
          </div>
          <div className="space-y-3">
            <h3 className="font-medium text-primary-text">Materials weighed</h3>
            {materialAvailability?.error ? (
              <StatusNotice severity="error">
                <div className="flex flex-wrap items-center gap-2">
                  <span>{materialAvailability.error}</span>
                  <button type="button" className="btn-border" onClick={() => setMaterialRetry(value => value + 1)}>Retry</button>
                </div>
              </StatusNotice>
            ) : initialMaterials?.length === 0 ? (
              <StatusNotice>No active mixing materials stocked in kg match this grade.</StatusNotice>
            ) : null}
            {materials.map((row, index) => (
              <div key={row.key} className="grid grid-cols-2 items-start gap-3 border-b border-color-100 pb-3 sm:grid-cols-[minmax(0,1fr)_8rem_auto]">
                <div className="col-span-2 min-w-0 sm:col-span-1">
                  <ItemSelectInput
                    key={`${grade}:${row.key}`}
                    name={`mixing-material-${row.key}`}
                    label="Material"
                    placeholder={!grade ? 'Select the grade first' : !materialAvailability ? 'Loading materials…' : 'Search silica, alumina, zirconia or Shot'}
                    value={itemId(row.item) || ''}
                    selectedItem={row.item}
                    excludedItemIds={materials.filter(other => other.key !== row.key).map(other => itemId(other.item)).filter(Boolean)}
                    onItemChange={item => updateMaterial(row.key, {
                      item,
                      weightKg: itemId(item) === itemId(row.item) ? row.weightKg : '',
                    })}
                    searchItems={searchItems}
                    disabled={!initialMaterials?.length}
                    className="min-w-0 pr-9"
                    parent_className="mb-0"
                    dropdownHeight="max-h-48"
                    inlineDropdown
                    required
                  />
                </div>
                <CustomInput label="Actual kg" name={`mixing-weight-${row.key}`} type="number" min={MIN_MATERIAL_KG} step="any"
                  value={row.weightKg} onChange={event => updateMaterial(row.key, { weightKg: event.target.value })}
                  parent_className="mb-0" inlineError required />
                {materials.length > 1 ? (
                  <button type="button" className="btn-border mt-6 justify-self-end" aria-label={`Remove material ${index + 1}`}
                    onClick={() => setMaterials(current => current.filter(material => material.key !== row.key))}>Remove</button>
                ) : null}
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-2">
              {materials.length < 24 ? (
                <div className="flex flex-wrap items-center gap-2">
                  <AddButton title="Add material" size="sm" disabled={!completeMaterials} onClick={addMaterial} />
                  {!completeMaterials ? (
                    <span className="text-xs text-secondary-text">Select a material and enter its weight before adding another.</span>
                  ) : null}
                </div>
              ) : null}
              <p className="ml-auto text-sm font-medium text-primary-text">Total {mixingWeight(total)}</p>
            </div>
          </div>
          <details className="rounded-lg border border-color-100 px-3 py-2 text-sm">
            <summary className="cursor-pointer font-medium text-primary-text">Add a remark</summary>
            <div className="mt-3 space-y-3">
              <TextArea label="Remark" name="mixingBatchNote" rows={2} maxLength={500} value={note}
                onChange={event => setNote(event.target.value)} parentClass="mb-0" />
            </div>
          </details>
        </fieldset>
        {error ? <StatusNotice severity="error">{error}</StatusNotice> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-border" disabled={saving} onClick={onClose}>Cancel</button>
          <SubmitButton label="Save batch and issue stock" loading={saving} disabled={!warehouseId || Boolean(warehouseError) || !initialMaterials?.length} />
        </div>
      </form>
    </Dialog>
  );
}

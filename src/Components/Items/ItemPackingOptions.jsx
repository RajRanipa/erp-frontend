'use client';

import { useCallback, useEffect, useState } from 'react';
import Loading from '@/Components/Loading';
import StatusNotice from '@/Components/StatusNotice';
import AddButton from '@/Components/buttons/AddButton';
import SubmitButton from '@/Components/buttons/SubmitButton';
import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';
import CustomInput from '@/Components/inputs/CustomInput';
import ItemSelectInput, { ItemSpecifications } from '@/Components/inputs/ItemSelectInput';
import Table from '@/Components/layout/Table';
import { Toast } from '@/Components/toast';
import useAuthz from '@/hooks/useAuthz';
import { axiosInstance, getApiEnvelope, getApiErrorMessage } from '@/lib/axiosInstance';
import { packingTypeName } from '@/utils/packingDisplay.mjs';

import { editPackingOption, packingMaterial, preparePackingOption } from './packingOptionForm.mjs';

const newOption = () => ({ material: null, unitsPerPack: 1, hmiPackingType: null, revision: 0, active: true });

export default function ItemPackingOptions({ item }) {
  const { can } = useAuthz();
  const endpoint = `/api/item-master/items/${item._id}/packing-options`;
  const searchMaterials = useCallback(({ search, limit }, signal) =>
    axiosInstance.get(`/api/item-master/items/${item._id}/packing-materials`, { params: { search, limit }, signal }), [item._id]);
  const [catalog, setCatalog] = useState(null);
  const [error, setError] = useState('');
  const [editor, setEditor] = useState(null);
  const [saving, setSaving] = useState(false);
  const mayEdit = can('items:update');
  const available = !['blocked', 'archived'].includes(item.status);

  const load = useCallback(async signal => {
    try {
      const response = await axiosInstance.get(endpoint, { signal });
      if (!signal?.aborted) {
        setCatalog(response.data);
        setError('');
      }
    } catch (err) {
      if (!signal?.aborted) setError(getApiErrorMessage(err, 'Unable to load packing options'));
    }
  }, [endpoint]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const save = async payload => {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const { data } = await axiosInstance.put(endpoint, payload);
      const savedOption = data.option;
      setCatalog(current => ({
        ...current,
        options: [...current.options.filter(row => row._id !== savedOption._id), savedOption]
          .sort((left, right) => left.label.localeCompare(right.label) || left.unitsPerPack - right.unitsPerPack),
      }));
      setEditor(null);
      Toast.success(payload.active ? 'Packing option saved' : 'Packing option retired');
    } catch (err) {
      const message = getApiErrorMessage(err, 'Unable to save packing option');
      if (err?.response?.status === 409) {
        await load();
        const code = getApiEnvelope(err)?.error?.code || err.response.data?.code;
        if (code === 'PACKING_OPTION_STALE') setEditor(null);
      }
      setError(message);
    } finally {
      setSaving(false);
    }
  };

  if (!catalog && !error) return <Loading variant="skeleton" className="h-40" />;
  const options = catalog?.options || [];
  const hmiPackingTypes = catalog?.hmiPackingTypes || [];
  const hmiChoices = [
    { value: 'manual', label: 'Manual only' },
    ...hmiPackingTypes.map(type => ({ value: type.value, label: `${type.value} · ${type.label}` })),
  ];
  const isBlanket = item.familyId?.code === 'BLANKET';
  const capacityLabel = isBlanket ? 'Rolls per pack' : 'Units per pack';
  const { duplicate, mappingError, payload } = preparePackingOption(editor, options, hmiPackingTypes);

  const columns = [
    {
      key: 'label', header: 'Packing choice', render: option => {
        const material = packingMaterial(option);
        const type = packingTypeName(option) || 'Packing type not recorded';
        if (!material) return type;
        return <div><div>{type}</div>
          <ItemSpecifications item={material} /></div>;
      },
    },
    { key: 'hmiPackingType', header: 'HMI packing type', render: option =>
      hmiChoices.find(choice => choice.value === (option.hmiPackingType ?? 'manual'))?.label || option.hmiPackingType },
    { key: 'unitsPerPack', header: capacityLabel },
    { key: 'active', header: 'Option status', render: option => {
      if (!option.active) return 'Retired';
      return option.selectable === false ? 'Material unavailable for setup' : 'Active';
    } },
  ];
  if (mayEdit) columns.push({
    key: 'actions', header: 'Action', render: option => (
      <div className="flex flex-wrap gap-2">
        {available && <button type="button" className="btn-border" disabled={saving || Boolean(editor)}
          onClick={() => { setError(''); setEditor(editPackingOption(option)); }}>
          {option.active ? 'Edit' : 'Reactivate'}
        </button>}
        {option.active && <button type="button" className="btn-border" disabled={saving || Boolean(editor)}
          onClick={() => save({
            optionId: option._id, unitsPerPack: option.unitsPerPack,
            expectedRevision: option.revision, active: false,
          })}>Retire</button>}
      </div>
    ),
  });

  return <section className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold">Packing options</h1>
        <p className="mt-1 text-sm text-secondary-text">
          {isBlanket
            ? 'HMI 1 · Plastic Bag with 1 roll uses the inner bag from the active BOM. Set up outer packing by material and roll count below.'
            : 'Materials already in this item’s active BOM are excluded.'}
        </p>
      </div>
      {catalog && mayEdit && available && !editor && <AddButton title="Add packing option" disabled={saving}
        onClick={() => { setError(''); setEditor(newOption()); }} />}
    </div>
    {error && <StatusNotice severity="error">{error}
      {!catalog && <button className="ml-3 underline" type="button" onClick={() => load()}>Retry</button>}
    </StatusNotice>}
    {editor && <form className="space-y-3 rounded-xl border border-color-100 p-4"
      onSubmit={event => { event.preventDefault(); if (payload) save(payload); }}>
      <h2 className="font-semibold">{editor.revision ? 'Update packing option' : 'New packing option'}</h2>
      <div className="grid gap-x-4 md:grid-cols-3">
        <ItemSelectInput name="packingChoice" label="Packing material"
          placeholder="Search packaging name, SKU or size" required disabled={saving}
          value={editor.material?._id || ''} selectedItem={editor.material}
          searchItems={searchMaterials}
          onItemChange={material => setEditor(current => ({ ...current, material }))} />
        <AdaptiveSelectInput name="hmiPackingType" label="HMI packing type" options={hmiChoices}
          value={editor.hmiPackingType ?? 'manual'} disabled={saving} readOnly={saving}
          onChange={event => setEditor({ ...editor, hmiPackingType: Number(event.target.value) || null })} />
        <CustomInput type="number" min="1" step="1" name="unitsPerPack" label={capacityLabel} required
          value={editor.unitsPerPack} disabled={saving || Boolean(editor.revision)}
          onChange={event => setEditor({ ...editor, unitsPerPack: event.target.value })} />
      </div>
      {duplicate && <StatusNotice>This packing choice and capacity already exist. Open the existing option to change it.</StatusNotice>}
      {mappingError && <StatusNotice>{mappingError}</StatusNotice>}
      <div className="flex gap-2">
        <SubmitButton label={editor.active ? 'Save option' : 'Reactivate option'} loading={saving} disabled={!payload} />
        <button type="button" className="btn-border" disabled={saving} onClick={() => { setEditor(null); setError(''); }}>Cancel</button>
      </div>
    </form>}
    {catalog && <Table columns={columns} data={options} rowKey={row => row._id} sortable={false}
      emptyMessage="No packing options have been configured for this item." />}
  </section>;
}

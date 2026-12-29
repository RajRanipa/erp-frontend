'use client';

import { useState } from 'react';
import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';
import CustomInput from '@/Components/inputs/CustomInput';
import TextArea from '@/Components/inputs/TextArea';
import SubmitButton from '@/Components/buttons/SubmitButton';
import { Toast } from '@/Components/toast';
import { axiosInstance } from '@/lib/axiosInstance';
import { packingCapacity, packingTypeName } from '@/utils/packingDisplay.mjs';

export default function ApprovedPackForm({ item, options, warehouses, defaultWarehouse, onPosted }) {
  const [optionId, setOptionId] = useState('');
  const [warehouseId, setWarehouseId] = useState(defaultWarehouse);
  const [materialsWarehouse, setMaterialsWarehouse] = useState('');
  const [packNo, setPackNo] = useState('');
  const [destinationBin, setDestinationBin] = useState('');
  const [sourceLot, setSourceLot] = useState('');
  const [serials, setSerials] = useState('');
  const [actual, setActual] = useState('');
  const [operation, setOperation] = useState('PACK');
  const [saving, setSaving] = useState(false);
  const [last, setLast] = useState('');
  const active = options.filter(row => row.active && row.materialAvailable !== false);
  const selected = active.find(row => row._id === optionId);
  const tracked = item?.trackingPolicy?.serialTracked;
  const serialNos = serials.trim().split(/[\s,]+/).filter(Boolean);
  const quantity = tracked ? serialNos.length : Number(actual);
  const duplicates = serialNos.length !== new Set(serialNos).size;
  const allowed = selected?.active && Number.isSafeInteger(quantity) && quantity > 0
    && quantity <= selected.unitsPerPack && !duplicates;
  const submit = async event => {
    event.preventDefault();
    if (!allowed || saving) return;
    setSaving(true);
    try {
      const response = await axiosInstance.post('/api/inventory/packings', {
        itemId: item._id, optionId, revision: selected.revision, packNo: packNo.trim(),
        warehouseId, packagingWarehouseId: materialsWarehouse || warehouseId,
        serialNos, quantity, destinationBin, sourceLotNo: sourceLot.trim(), repack: operation === 'REPACK',
      });
      const receipt = response.data.entries?.find(row => row.direction === 'IN');
      setLast([`${receipt?.lotNo || packNo}`, `${quantity} ${item.baseUom}`, packingTypeName(selected)].filter(Boolean).join(' · '));
      Toast.success(response.api?.message || 'Pack posted');
      setPackNo('');
      setSourceLot('');
      setSerials('');
      setActual('');
      onPosted();
    } catch (error) {
      Toast.error(error.response?.data?.message || 'Unable to post pack. Retry with the same pack reference.');
    } finally {
      setSaving(false);
    }
  };

  if (!active.length) return <p>Posting requires an active packing option with a packaging item available for inventory consumption.</p>;
  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-1 gap-x-4 md:grid-cols-3">
        <AdaptiveSelectInput label="Operation" name="packOperation" value={operation}
          onChange={event => { setOperation(event.target.value); setSourceLot(''); }}
          options={[{ value: 'PACK', label: 'Close a new pack' }, { value: 'REPACK', label: 'Replace an existing outer pack' }]} required />
        <AdaptiveSelectInput label="Finished stock warehouse" name="packingLocation" value={warehouseId}
          onChange={event => { setWarehouseId(event.target.value); setSourceLot(''); setSerials(''); }}
          options={warehouses} required />
        <AdaptiveSelectInput label="Packaging stock warehouse" name="packingMaterialsLocation" value={materialsWarehouse || warehouseId}
          onChange={event => setMaterialsWarehouse(event.target.value)} options={warehouses} required />
        <AdaptiveSelectInput label="Approved packing" name="packingOption" value={optionId}
          onChange={event => setOptionId(event.target.value)} required options={active.map(row => ({
            value: row._id, label: [packingTypeName(row) || 'Packing option', packingCapacity(row, item.baseUom)].filter(Boolean).join(' · '),
          }))} />
        <CustomInput label="New physical pack reference" name="packNo" placeholder="Unique number on the pack"
          value={packNo} onChange={event => setPackNo(event.target.value)} required />
        <CustomInput label="Destination bin (optional)" name="packDestinationBin" placeholder="Use the source bin"
          value={destinationBin} onChange={event => setDestinationBin(event.target.value)} />
        {(!tracked || operation === 'REPACK') && <CustomInput label={operation === 'REPACK' ? 'Existing pack lot number' : 'Source lot number'}
          name="packingSourceLot" value={sourceLot} onChange={event => setSourceLot(event.target.value)} required />}
        {!tracked && <CustomInput label="Actual units in this pack" name="packActual" type="number" min="1" step="1"
          max={selected?.unitsPerPack} value={actual} onChange={event => setActual(event.target.value)} required />}
      </div>
      {tracked && <TextArea label="Unit serial numbers" name="packingSerials" placeholder="Scan or enter one serial per line"
        value={serials} onChange={event => setSerials(event.target.value)} required />}
      {tracked && <p className="text-sm text-secondary-text">
        Use the same selected product and current packing type for every serial. Add a different packing type in a separate operation.
      </p>}
      {selected && <p className={duplicates || quantity > selected.unitsPerPack ? 'text-error' : 'text-sm'}>
        {duplicates ? 'A serial appears more than once.' : `${quantity || 0} of ${selected.unitsPerPack} units. `}
        {selected.outerItemId && 'One outer packing unit will be issued for this pack.'}
      </p>}
      {operation === 'REPACK' && <p className="text-sm">Include the remaining contents of the old pack. Its used outer packaging stays consumed.</p>}
      <SubmitButton label="Post this pack" disabled={!allowed} loading={saving} />
      {last && <p role="status">Posted {last}</p>}
    </form>
  );
}

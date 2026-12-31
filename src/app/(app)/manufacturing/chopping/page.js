'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import useAuthz from '@/hooks/useAuthz';
import CustomInput from '@/Components/inputs/CustomInput';
import SelectInput from '@/Components/inputs/SelectInput';
import SubmitButton from '@/Components/buttons/SubmitButton';
import StatusNotice from '@/Components/StatusNotice';
import { Toast } from '@/Components/toast';
import { axiosInstance, getApiErrorMessage } from '@/lib/axiosInstance';
import { MIXING_GRADES, mixingWeight, operationRequestKey } from '../lib/mixing';

const materials = [
  { value: 'NC_ROLL', label: 'NC roll' },
  { value: 'ET', label: 'ET' },
];
const emptyEntry = { sourceType: '', grade: '', outputQuantity: '' };

export default function ChoppingBatchPage() {
  const { can } = useAuthz();
  const stockAccess = can(['production:create', 'inventory:read', 'items:read', 'warehouses:read']);
  const [form, setForm] = useState(emptyEntry);
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState('');
  const pending = useRef(false);
  const submissionKey = useRef(null);

  function update(field, value) {
    setForm(current => ({ ...current, [field]: value }));
    setReceipt('');
  }

  async function submit(event) {
    event.preventDefault();
    if (pending.current) return;
    const quantity = Number(form.outputQuantity);
    if (!form.sourceType || !form.grade || !Number.isFinite(quantity) || quantity <= 0) {
      Toast.error('Choose the material and grade, then enter the weight after chopping.');
      return;
    }
    pending.current = true;
    submissionKey.current ??= operationRequestKey('chopping');
    setSaving(true);
    try {
      const { data } = await axiosInstance.post('/api/manufacturing/chopping-batches', {
        sourceType: form.sourceType,
        grade: form.grade,
        outputQuantity: quantity,
      }, { headers: { 'Idempotency-Key': submissionKey.current } });
      const reference = data?.batch?.batchNo;
      setReceipt([
        reference || 'Chopping entry recorded',
        materials.find(row => row.value === form.sourceType).label,
        form.grade + ' °C',
        mixingWeight(quantity),
        data?.batch?.status === 'POSTED' ? 'Stock reconciled' : 'Stock reconciliation pending',
      ].join(' · '));
      setForm(emptyEntry);
      submissionKey.current = null;
    } catch (error) {
      Toast.error(getApiErrorMessage(error, 'Unable to post chopping batch'));
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="max-w-2xl space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-xl font-semibold">Chopping batch</h1>
        {stockAccess && <nav aria-label="Chopping stock" className="flex flex-wrap gap-4 text-sm">
          <Link className="text-blue-500 hover:underline" href="/manufacturing/chopping/second">Second chopping</Link>
          {can('production:read') && <Link className="text-blue-500 hover:underline" href="/manufacturing/chopping/reconcile">Reconcile stock</Link>}
        </nav>}
      </div>
      <fieldset disabled={saving} className="grid gap-x-4 rounded-xl border border-color-100 p-5 sm:grid-cols-2">
        <SelectInput name="choppingSource" label="Material chopped" value={form.sourceType}
          onChange={event => update('sourceType', event.target.value)} options={materials} required />
        <SelectInput name="choppingGrade" label="Grade" value={form.grade}
          onChange={event => update('grade', event.target.value)} options={MIXING_GRADES} required />
        <CustomInput name="choppedWeight" label="Weight after chopping (kg)" type="number" min="0.000001"
          step="0.000001" value={form.outputQuantity} onChange={event => update('outputQuantity', event.target.value)}
          required parent_className="mb-0" />
      </fieldset>
      <SubmitButton label="Record chopping" loading={saving} />
      {receipt && <StatusNotice>{receipt}</StatusNotice>}
    </form>
  );
}

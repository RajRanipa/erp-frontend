'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import CustomInput from '@/Components/inputs/CustomInput';
import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';
import ItemSelectInput from '@/Components/inputs/ItemSelectInput';
import SubmitButton from '@/Components/buttons/SubmitButton';
import { Toast } from '@/Components/toast';
import { useWarehouses } from '@/hooks/useWarehouses';
import useAuthz from '@/hooks/useAuthz';
import { axiosInstance } from '@/lib/axiosInstance';

export default function CreateProductionOrderPage() {
  const router = useRouter();
  const { can } = useAuthz();
  const { list: warehouses } = useWarehouses();
  const [bomResult, setBomResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    outputItemId: '',
    plannedQuantity: '',
    sourceWarehouseId: '',
    outputWarehouseId: '',
    notes: '',
  });

  const { outputItemId } = form;
  useEffect(() => {
    if (!outputItemId) return;
    const controller = new AbortController();
    axiosInstance.get('/api/manufacturing/orders/bom-options', {
      params: { outputFamilyCode: 'MODULE', outputItemId },
      signal: controller.signal,
    }).then(response => {
      if (controller.signal.aborted) return;
      const bom = (response.data || []).find(row => String(row.outputItemId?._id ?? row.outputItemId) === outputItemId);
      setBomResult({ outputItemId, bom });
    }).catch(error => {
      if (controller.signal.aborted) return;
      setBomResult({ outputItemId, error: error?.response?.data?.message || 'Unable to load the BOM' });
    });
    return () => controller.abort();
  }, [outputItemId]);

  const selectedBom = bomResult?.outputItemId === outputItemId ? bomResult : null;
  const activeBom = selectedBom?.bom;
  const set = (field, value) => setForm(current => ({ ...current, [field]: value }));
  const submit = async event => {
    event.preventDefault();
    if (saving || !activeBom) return;
    setSaving(true);
    try {
      const response = await axiosInstance.post('/api/manufacturing/orders', { ...form, recipeId: activeBom._id });
      Toast.success(response?.api?.message || 'Production Order created');
      router.push(`/manufacturing/orders/${response.data._id}`);
    } catch (error) {
      Toast.error(error?.response?.data?.message || 'Unable to create Production Order');
    } finally {
      setSaving(false);
    }
  };
  const warehouseOptions = warehouses.map(warehouse => ({
    value: warehouse._id,
    label: `${warehouse.code || ''} · ${warehouse.name}`,
  }));

  return (
    <form onSubmit={submit} className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold">New Module Order</h1>
        <p className="mt-1 text-sm text-secondary-text">
          The Module’s active BOM sets the material and packing requirements. Board customer orders start in{' '}
          {can('salesorders:submit') ? <Link className="text-action hover:underline" href="/sales-orders/create">Sales Orders</Link> : 'Sales Orders'}.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-x-5 rounded-xl border border-white-100 p-5 md:grid-cols-2">
        <ItemSelectInput
          label="Module item"
          name="outputItemId"
          placeholder="Search Module items"
          value={form.outputItemId}
          onChange={event => {
            if (event.target.value === outputItemId) return;
            setBomResult(null);
            set('outputItemId', event.target.value);
          }}
          filters={{ manufacturable: true, familyCode: 'MODULE' }}
          required
        />
        <CustomInput
          label="Planned Quantity"
          name="plannedQuantity"
          type="number"
          min="0.000001"
          step="any"
          value={form.plannedQuantity}
          onChange={event => set('plannedQuantity', event.target.value)}
          required
        />
        <AdaptiveSelectInput
          label="Material Warehouse"
          name="sourceWarehouseId"
          placeholder="Select warehouse"
          value={form.sourceWarehouseId}
          onChange={event => set('sourceWarehouseId', event.target.value)}
          options={warehouseOptions}
          required
        />
        <AdaptiveSelectInput
          label="Output Warehouse"
          name="outputWarehouseId"
          placeholder="Select warehouse"
          value={form.outputWarehouseId}
          onChange={event => set('outputWarehouseId', event.target.value)}
          options={warehouseOptions}
          required
        />
        <CustomInput
          label="Notes"
          name="notes"
          value={form.notes}
          onChange={event => set('notes', event.target.value)}
        />
      </div>
      {outputItemId && (
        <p role="status" className="text-sm text-secondary-text">
          {!selectedBom && 'Checking for an active BOM…'}
          {selectedBom?.error}
          {activeBom && `Using BOM revision ${activeBom.revision}`}
          {selectedBom && !selectedBom.error && !activeBom && (
            <>This item needs an active BOM. {can('bom:read') && <Link className="text-action hover:underline" href="/items/boms">Open BOMs</Link>}</>
          )}
        </p>
      )}
      <SubmitButton loading={saving} disabled={!activeBom} label="Create Draft Order" />
    </form>
  );
}

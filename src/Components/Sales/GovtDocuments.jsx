'use client';

import { useRef, useState } from 'react';
import { apiClient, getApiErrorMessage } from '@/lib/axiosInstance';
import CustomInput from '@/Components/inputs/CustomInput';
import SelectInput from '@/Components/inputs/SelectInput';
import Dialog from '@/Components/Dialog';
import SubmitButton from '@/Components/buttons/SubmitButton';
import StatusNotice from '@/Components/StatusNotice';
import { panel, secondary } from '@/app/(app)/sales-orders/ui';
import { useSalesAccess, money } from './shared';

export default function GovtDocuments({ voucher, onRefresh }) {
  const { canSubmit } = useSalesAccess();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sending = useRef(false);
  const govt = voucher.government || {};
  const registered = govt.irn?.status === 'SUCCESS';
  const operation = registered ? 'EWB' : 'IRN';
  const current = registered ? govt.ewb : govt.irn;
  const label = registered ? 'e-way bill' : 'IRN';
  const [form, setForm] = useState({ vehicle: voucher.vehicleNo || '', vehicleType: 'R', distance: '', transporter: '', confirmNumber: '' });
  const change = e => setForm({ ...form, [e.target.name]: e.target.value });
  if (voucher.reversedById || !['INVOICE','CREDIT_NOTE','DEBIT_NOTE'].includes(voucher.kind)) return null;
  const goods = voucher.kind === 'INVOICE' && voucher.lines.some(line => line.itemId);
  const done = registered && (!goods || govt.ewb?.status === 'SUCCESS');
  const uncertain = ['PENDING','UNKNOWN'].includes(current?.status);
  const eligible = voucher.customer.gstin && voucher.shippingAddress === voucher.customer.address;
  const enabled = eligible && govt.configured && canSubmit && !uncertain && !done;
  async function submit(event) {
    event.preventDefault();
    if (!enabled || sending.current || form.confirmNumber !== voucher.number || (registered && form.distance === '')) return;
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      await apiClient.post('/api/sales/' + voucher._id + '/government', {
        operation, environment: govt.environment, confirmNumber: form.confirmNumber,
        ...(registered && { vehicle: form.vehicle, vehicleType: form.vehicleType,
          transporter: form.transporter, distance: Number(form.distance) }),
      }, { timeout: 55000 });
    } catch (cause) { setError(getApiErrorMessage(cause)); }
    finally {
      setOpen(false);
      setForm(prev => ({ ...prev, confirmNumber: '' }));
      try { await onRefresh(); } finally { setBusy(false); sending.current = false; }
    }
  }
  return <section className={panel + ' flex flex-col gap-3 text-sm'}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">GST documents</h2>
      <span className="rounded-md bg-current/5 px-2 py-1 text-xs font-medium">
        {govt.environment === 'sandbox' ? 'Sandbox · test only' : govt.environment === 'production' ? 'Production' : 'Offline'}
      </span>
    </div>
    {registered && <p>IRN registered · {govt.irn.ackNo}</p>}
    {govt.ewb?.ewbNo && <p>E-way bill {govt.ewb.ewbNo}</p>}
    {error && <StatusNotice severity="error">{error}</StatusNotice>}
    {uncertain ? <StatusNotice>Submission pending or unconfirmed. Check the NIC portal before taking further action. Repeat submission is blocked.</StatusNotice>
      : !done && (!eligible ? <p>NIC submission supports registered domestic customers with matching billing and shipping addresses. Review this voucher separately.</p>
        : !govt.configured ? <p>NIC API credentials are required to submit. Posting and printing a review copy leave the GST portal unchanged.</p>
        : !canSubmit ? <p>A user with GST submission permission can register this document.</p>
        : current?.status === 'REJECTED' && <StatusNotice>Previous submission failed. Check the details before trying again.</StatusNotice>)}
    {enabled && <button className={secondary} disabled={busy} onClick={() => {
      setForm(prev => ({ ...prev, vehicle: prev.vehicle || voucher.vehicleNo || '', confirmNumber: '' }));
      setOpen(true);
    }}>Review for {label}</button>}
    {open && enabled && <Dialog open title={'Generate ' + label} side="center" size="md" className="max-h-[95dvh]"
      onClose={busy ? undefined : () => setOpen(false)} closeOnOverlay={false}>
      <form className="flex flex-col gap-3" onSubmit={submit}>
        <StatusNotice>{govt.environment === 'production' ? 'This sends a real document to NIC.' : 'This sends data to the NIC test environment.'} Confirm the details before submitting.</StatusNotice>
        <p className="font-medium">{voucher.number} · {money(voucher.totals.totalPaise)}</p>
        <p>{voucher.customer.name} · {voucher.customer.gstin}</p>
        <p>{voucher.shippingAddress}</p>
        {registered && <div className="grid gap-3 sm:grid-cols-2">
          <CustomInput label="Road vehicle" name="vehicle" value={form.vehicle} onChange={change} maxLength={20} required />
          <SelectInput label="Vehicle type" name="vehicleType" value={form.vehicleType} onChange={change}
            options={[{ value: 'R', label: 'Regular' }, { value: 'O', label: 'Over-dimensional' }]} />
          <CustomInput label="Distance (km)" name="distance" type="number" min={0} step={1} max={4000} value={form.distance} onChange={change} required />
          <CustomInput label="Transporter ID (optional)" name="transporter" maxLength={15} value={form.transporter} onChange={change} />
        </div>}
        <CustomInput name="confirmNumber" label="Type the voucher number to confirm" value={form.confirmNumber} onChange={change} required />
        <div className="flex flex-wrap gap-2">
          <button type="button" className={secondary} onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
          <SubmitButton type="submit" loading={busy} disabled={form.confirmNumber !== voucher.number}>Send to NIC</SubmitButton>
        </div>
      </form>
    </Dialog>}
  </section>;
}

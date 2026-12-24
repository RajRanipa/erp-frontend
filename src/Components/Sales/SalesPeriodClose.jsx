'use client';

import { useState } from 'react';
import Dialog from '@/Components/Dialog';
import CustomInput from '@/Components/inputs/CustomInput';
import CheckBox from '@/Components/inputs/CheckBox';
import SubmitButton from '@/Components/buttons/SubmitButton';
import StatusNotice from '@/Components/StatusNotice';
import { secondary } from '@/app/(app)/sales-orders/ui';
import { apiClient, getApiErrorMessage } from '@/lib/axiosInstance';
import { formatDate } from '@/utils/date.mjs';
import { useSalesAccess } from './shared';
import { voucherToday } from './voucherFormatting.mjs';

function shiftDay(iso, offset) {
  const day = new Date(`${iso}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + offset);
  return day.toISOString().slice(0, 10);
}

export default function SalesPeriodClose({ closedThrough, onRefresh }) {
  const { canClose } = useSalesAccess();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  if (!canClose) return null;

  const through = saved > (closedThrough || '') ? saved : closedThrough;
  const min = through ? shiftDay(through, 1) : '2000-01-01';
  const max = shiftDay(voucherToday(), -1);
  const valid = date >= min && date <= max && confirmed;

  async function submit(event) {
    event.preventDefault();
    if (busy || !valid) return;
    setBusy(true);
    setError('');
    try {
      await apiClient.post('/api/sales/close', { date, confirm: true });
      setSaved(date);
      setOpen(false);
      await onRefresh();
    } catch (cause) {
      setError(getApiErrorMessage(cause));
    } finally { setBusy(false); }
  }

  return <>
    <button type="button" className={secondary} disabled={busy || min > max}
      onClick={() => { setDate(''); setConfirmed(false); setError(''); setOpen(true); }}>
      {min > max ? 'Closed through yesterday' : 'Close period'}
    </button>
    {!open && saved && <span role="status" className="text-sm">Closed through {formatDate(saved)}</span>}
    {!open && error && <StatusNotice severity="error">Refresh the register to see the latest period.</StatusNotice>}
    {open && <Dialog open title="Close sales period" size="sm" side="center" className="max-h-[95dvh]"
      closeOnOverlay={false} onClose={busy ? undefined : () => setOpen(false)}
      actions={<>
        <button className={secondary} type="button" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
        <SubmitButton form="sales-close-period" className="bg-red-700 normal-case hover:bg-red-800" loading={busy}
          disabled={!valid}>Close period</SubmitButton>
      </>}>
      <form id="sales-close-period" className="flex flex-col gap-3" onSubmit={submit}>
        <StatusNotice>
          Closing is permanent for this company. No sales vouchers, adjustments, payments or reversals can be
          posted on or before the selected date. Review the register before closing.
        </StatusNotice>
        <p className="text-sm">{through ? `Currently closed through ${formatDate(through)}. ` : ''}
          Choose a past date in Indian Standard Time.</p>
        <CustomInput type="date" name="closingDate" label="Close through (inclusive)" required
          value={date} min={min} max={max} disabled={busy} parent_className="mb-0" inlineError
          onChange={event => { setDate(event.target.value); setConfirmed(false); setError(''); }} />
        <CheckBox name="confirmSalesClose" labelPlacement="inline" parent_className="mb-0 text-sm"
          label={date ? `I confirm permanent closure through ${formatDate(date)}.` : 'Confirm permanent closure'}
          disabled={busy || !date || date < min || date > max} checked={confirmed}
          onChange={event => setConfirmed(event.target.checked)} />
        {error && <StatusNotice severity="error">{error}</StatusNotice>}
      </form>
    </Dialog>}
  </>;
}

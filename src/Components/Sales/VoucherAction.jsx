'use client';

import { useState } from 'react';
import Dialog from '@/Components/Dialog';
import StatusNotice from '@/Components/StatusNotice';
import SubmitButton from '@/Components/buttons/SubmitButton';
import CheckBox from '@/Components/inputs/CheckBox';
import CustomInput from '@/Components/inputs/CustomInput';
import SelectInput from '@/Components/inputs/SelectInput';
import TextArea from '@/Components/inputs/TextArea';
import { salesRequestId, secondary } from '@/app/(app)/sales-orders/ui';
import { apiClient, getApiErrorMessage } from '@/lib/axiosInstance';
import { formatDate } from '@/utils/date.mjs';
import { kindLabels, money } from './shared';
import { voucherToday } from './voucherFormatting.mjs';
import { VoucherTotals } from './VoucherDocument';
import VoucherJournal from './VoucherJournal';

const modes = [{ label: 'Bank', value: 'BANK' }, { label: 'Cash', value: 'CASH' }];

function NoteLines({ voucher, credit, rows, setRows }) {
  const change = (index, patch) => setRows(current => current.map((row, i) => i === index ? { ...row, ...patch } : row));
  return <fieldset className="flex flex-col gap-2">
    <legend className="font-semibold">Adjust invoice lines</legend>
    <p className="text-sm">Use the net rate change per unit, excluding GST. The original GST rate applies. This adjusts the account only. Record physical returns separately in inventory.</p>
    {voucher.lines.map((line, index) => {
      const row = rows[index];
      return <div key={index} className="flex flex-col gap-2 rounded-lg border border-white-200 p-3">
        <CheckBox name={`line-${index}`} label={`${index + 1}. ${line.description}`} labelPlacement="inline"
          checked={row.selected} onChange={event => change(index, { selected: event.target.checked })}
          disabled={credit && !line.remainingTaxablePaise} parent_className="mb-0" />
        <p className="text-xs">Billed {line.quantity} {line.unit} · {line.gstRate}% GST · Taxable {money(line.taxablePaise)}
          {credit && ` · Available to credit ${money(line.remainingTaxablePaise)} before GST`}</p>
        {row.selected && credit && <CheckBox name={`full-${index}`} label="Credit full remaining value"
          labelPlacement="inline" checked={row.full} parent_className="mb-0"
          onChange={event => change(index, { full: event.target.checked })} />}
        {row.selected && !row.full && <div className="grid gap-x-3 sm:grid-cols-2">
          <CustomInput type="number" name={`quantity-${index}`} label={`Quantity (${line.unit})`}
            min="0.000001" max={line.quantity} step="0.000001" value={row.quantity} required
            onChange={event => change(index, { quantity: event.target.value })} />
          <CustomInput type="number" name={`rate-${index}`} label="Rate change (₹)"
            min="0.0001" step="0.0001" value={row.rate} required
            onChange={event => change(index, { rate: event.target.value })} />
        </div>}
      </div>;
    })}
  </fieldset>;
}

function Review({ review }) {
  const { input, result } = review;
  return <div className="flex flex-col gap-4 text-sm">
    <p>{formatDate(input.date)}{input.paymentMode && ` · ${input.paymentMode}`}{input.reference && ` · ${input.reference}`}</p>
    {input.notes && <p className="whitespace-pre-wrap break-words">{input.notes}</p>}
    {input.lines && result.lines.map((line, index) => <div key={index} className="flex justify-between gap-2">
      <p>{line.description} · {input.lines[index].full ? 'Full remaining credit' : `${line.quantity} ${line.unit}`} · {line.gstRate}% GST</p>
      <strong>{money(line.totalPaise)}</strong>
    </div>)}
    <VoucherTotals totals={result.totals} showTaxes={!!input.lines} />
    <VoucherJournal journal={result.journal} />
    {input.lines && <p>Financial adjustment only. No stock movement will be posted.</p>}
    {input.kind === 'REVERSAL' && <StatusNotice>This will post the opposite journal entry and mark the original voucher as reversed. Check any stock or GST changes separately.</StatusNotice>}
  </div>;
}

export default function VoucherAction({ kind, voucher, onClose, post, posting, postError, clearPostError }) {
  const payment = kind === 'RECEIPT' || kind === 'REFUND';
  const reversal = kind === 'REVERSAL';
  const note = !payment && !reversal;
  const [date, setDate] = useState(voucherToday);
  const [amount, setAmount] = useState(() => payment ? (Math.abs(voucher.balancePaise) / 100).toFixed(2) : '');
  const [mode, setMode] = useState('BANK');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState(() => voucher.lines?.map(line => ({
    selected: false, quantity: String(line.quantity), rate: '', full: false,
  })));
  const [review, setReview] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [error, setError] = useState('');
  const busy = previewing || posting;

  async function preview(event) {
    event.preventDefault();
    if (busy || review) return;
    setError('');
    const input = { kind, date, notes: notes.trim(), reference: reference.trim() };
    if (reversal) input.reversalOf = voucher._id;
    else input.invoiceId = voucher._id;
    if (payment) Object.assign(input, { paymentMode: mode, amount });
    if (note) {
      input.lines = rows.flatMap(({ selected, full, quantity, rate }, lineIndex) => {
        if (!selected) return [];
        return full ? [{ lineIndex, full }] : [{ lineIndex, quantity, rate }];
      });
      if (!input.lines.length) return setError('Choose at least one invoice line to adjust.');
    }
    setPreviewing(true);
    try {
      input.requestId = salesRequestId();
      const { data } = await apiClient.post('/api/sales/preview', input);
      if (!data.previewToken) throw new Error('Missing preview. Refresh and try again.');
      setReview({ input, result: data });
    } catch (cause) { setError(getApiErrorMessage(cause, 'Unable to review this voucher. Try again.')); }
    finally { setPreviewing(false); }
  }

  const label = kindLabels[kind];
  return <Dialog open title={review ? `Review ${label.toLowerCase()}` : label} side="center" size="md"
    className="max-h-[95dvh]" closeOnOverlay={false} onClose={busy ? undefined : onClose}
    actions={<div className="w-full flex flex-col gap-2">
      {(error || postError) && <StatusNotice severity="error">{error || postError}</StatusNotice>}
      <div className="flex flex-wrap justify-between gap-2">
        {review ? <>
          <button type="button" className={secondary} disabled={busy} onClick={() => { clearPostError(); setReview(null); }}>Edit details</button>
          <SubmitButton type="button" loading={busy} className={reversal ? 'bg-red-700 hover:bg-red-800' : ''}
            onClick={() => post({ ...review.input, previewToken: review.result.previewToken })}>
            Post {label.toLowerCase()} · {money(review.result.totals.totalPaise)}
          </SubmitButton>
        </> : <>
          <button type="button" className={secondary} disabled={busy} onClick={onClose}>Cancel</button>
          <SubmitButton form="voucher-action" label="Review" loading={busy} />
        </>}
      </div>
    </div>}>
    <p className="font-semibold">{voucher.number} · {voucher.customer.name}</p>
    {review ? <Review review={review} /> : <form id="voucher-action" onSubmit={preview}>
      <fieldset disabled={busy}>
        <div className="grid gap-x-3 sm:grid-cols-2">
          <CustomInput type="date" name="date" label="Voucher date" value={date} min={voucher.related?.at(-1)?.date || voucher.date}
            max={voucherToday()} required onChange={event => setDate(event.target.value)} />
          {payment && <>
            <CustomInput type="number" label={`Amount (₹) · Max ${money(Math.abs(voucher.balancePaise))}`} name="amount"
              min="0.01" max={Math.abs(voucher.balancePaise) / 100} step="0.01" value={amount} required
              onChange={event => setAmount(event.target.value)} />
            <SelectInput label="Payment mode" name="paymentMode" value={mode} options={modes}
              onChange={event => setMode(event.target.value)} required />
          </>}
          <CustomInput name="reference" label={payment && mode === 'BANK' ? 'Bank reference' : 'Reference'}
            value={reference} required={payment && mode === 'BANK'} maxLength={100} onChange={event => setReference(event.target.value)} />
        </div>
        <TextArea label={payment ? 'Narration' : 'Reason'} name="notes" value={notes} required={!payment} rows={2}
          maxLength={1000} onChange={event => setNotes(event.target.value)} />
        {note && <NoteLines voucher={voucher} credit={kind === 'CREDIT_NOTE'} rows={rows} setRows={setRows} />}
      </fieldset>
    </form>}
  </Dialog>;
}

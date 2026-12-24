'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';
import CustomInput from '@/Components/inputs/CustomInput';
import TextArea from '@/Components/inputs/TextArea';
import SubmitButton from '@/Components/buttons/SubmitButton';
import StatusNotice from '@/Components/StatusNotice';
import InvoiceLines, { dispatchLine, goodsLine, invoiceLinePayload, serviceLine } from '@/Components/Sales/InvoiceLines';
import EntryPicker from '@/Components/Sales/SalesEntryPicker';
import InvoiceReview from '@/Components/Sales/InvoiceReview';
import { gstStates, useSalesAccess } from '@/Components/Sales/shared';
import useVoucherPosting from '@/Components/Sales/useVoucherPosting';
import { voucherToday } from '@/Components/Sales/voucherFormatting.mjs';
import { useUser } from '@/context/UserContext';
import { apiClient, getApiErrorMessage } from '@/lib/axiosInstance';
import { formatDate } from '@/utils/date.mjs';
import { salesRequestId } from '../../sales-orders/ui';

const api = '/api/sales';
const panel = 'rounded-xl border border-white-200 p-4';
const secondary = 'rounded-lg border border-white-200 px-3 py-2 text-sm hover:bg-white-100';
const stateOptions = Object.keys(gstStates).sort().map(value => ({ value, label: `${value} · ${gstStates[value]}` }));
const paymentModes = [['CREDIT', 'Credit'], ['CASH', 'Cash'], ['BANK', 'Bank']];
const sources = [['DISPATCH', 'From dispatch'], ['BILL_FIRST', 'Bill before dispatch'], ['SERVICE', 'Services']];
const read = async ([url]) => (await apiClient.get(url)).data;

function dueOn(date, days = 0) {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(date)) return '';
  const when = new Date(`${date}T00:00:00Z`);
  when.setUTCDate(when.getUTCDate() + Number(days || 0));
  return Number.isNaN(when.getTime()) ? '' : when.toISOString().slice(0, 10);
}

function Choice({ label, options, value, onChange }) {
  return <div className="flex w-fit flex-wrap gap-1 rounded-lg border border-white-200 p-1" role="group" aria-label={label}>
    {options.map(([key, title]) => <button key={key} type="button" aria-pressed={value === key}
      className={`rounded-md px-3 py-1.5 text-sm font-medium ${value === key ? 'bg-teal-700 text-white' : 'hover:bg-white-100'}`}
      onClick={() => onChange(key)}>{title}</button>)}
  </div>;
}

function InvoiceForm({ dispatch, billFirst, seller, reviewing, disabled, onPreview }) {
  const [customer, setCustomer] = useState(dispatch?.customer || null);
  const [placeOfSupply, setPlaceOfSupply] = useState(gstStates[customer?.stateCode] ? customer.stateCode : '');
  const [date, setDate] = useState(voucherToday);
  const [dueDate, setDueDate] = useState(() => dueOn(date, customer?.netDays));
  const [paymentMode, setPaymentMode] = useState('CREDIT');
  const [reference, setReference] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [lines, setLines] = useState(() => dispatch ? dispatch.lines.map(dispatchLine)
    : [billFirst ? goodsLine('goods-0') : serviceLine('service-0')]);
  const [taxInclusive, setTaxInclusive] = useState(false);
  const [roundOff, setRoundOff] = useState(false);
  const [notes, setNotes] = useState('');

  function chooseCustomer(next) {
    if (next?._id === customer?._id) return;
    setCustomer(next);
    setPlaceOfSupply(gstStates[next?.stateCode] ? next.stateCode : '');
    setDueDate(dueOn(date, next?.netDays));
    setShippingAddress('');
  }

  function submit(event) {
    event.preventDefault();
    if (!customer || !placeOfSupply || disabled) return;
    onPreview({
      kind: 'INVOICE', requestId: salesRequestId(), customerId: customer._id,
      ...(dispatch ? { dispatchId: dispatch._id } : {}),
      ...(billFirst ? { billFirst: true } : {}),
      date, dueDate: paymentMode === 'CREDIT' ? dueDate : date, paymentMode, reference: reference.trim(),
      placeOfSupply, shippingAddress: shippingAddress.trim(), lines: lines.map(invoiceLinePayload),
      taxInclusive, roundOff, notes: notes.trim(),
    });
  }

  return <form onSubmit={submit} onKeyDown={event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.defaultPrevented) {
      event.preventDefault();
      event.currentTarget.requestSubmit();
    }
  }}>
    <fieldset disabled={disabled} className="min-w-0 flex flex-col gap-4">
      <section className={`${panel} grid items-start gap-x-6 gap-y-4 lg:grid-cols-2`}>
        <div className="min-w-0">
          {dispatch?.customer ? <p className="mb-1 text-sm font-medium text-primary-text">Bill to</p> :
            <EntryPicker selected={customer} onSelect={chooseCustomer} />}
          {customer && <div className="mb-4 flex flex-col gap-0.5 break-words text-sm">
            {dispatch?.customer && <p className="text-base font-semibold">{customer.name}</p>}
            <p>{customer.gstin || 'Unregistered customer'}</p>
            <p className="whitespace-pre-line text-secondary-text">{customer.address || 'Billing address missing'}</p>
          </div>}
          <AdaptiveSelectInput force explicitSelection required name="placeOfSupply" label="Place of supply"
            placeholder="Choose state or union territory" value={placeOfSupply} options={stateOptions}
            onChange={event => setPlaceOfSupply(event.target.value)} />
          {placeOfSupply && seller?.stateCode && <p className="-mt-2 mb-4 text-sm text-secondary-text">
            {seller.stateCode === placeOfSupply ? 'Local supply · CGST + SGST / UTGST' : 'Interstate supply · IGST'}
          </p>}
          <TextArea name="shippingAddress" label="Ship to" value={shippingAddress} maxLength={500} rows={2} parentClass="mb-0"
            placeholder="Same as billing address" onChange={event => setShippingAddress(event.target.value)} />
        </div>
        <div className="min-w-0">
          <div className="mb-4">
            <p className="mb-1 text-sm font-medium text-primary-text">Payment</p>
            <Choice label="Payment" options={paymentModes} value={paymentMode} onChange={setPaymentMode} />
            {paymentMode !== 'CREDIT' && <p className="mt-2 text-sm">Posting also records full payment by {paymentMode.toLowerCase()}.</p>}
          </div>
          <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
            <CustomInput type="date" label="Invoice date" required name="date" value={date} min="2000-01-01" max={voucherToday()}
              onChange={e => {
                setDate(e.target.value);
                setDueDate(dueOn(e.target.value, customer?.netDays));
              }} />
            {paymentMode === 'CREDIT' && <CustomInput type="date" label="Due date" name="dueDate"
              min={date} max="2099-12-31" required value={dueDate} onChange={event => setDueDate(event.target.value)} />}
          </div>
          <CustomInput label={paymentMode === 'BANK' ? 'Bank transaction reference' : 'Reference'}
            name="reference" maxLength={100} required={paymentMode === 'BANK'} value={reference}
            onChange={event => setReference(event.target.value)} />
          <TextArea name="notes" label="Narration" rows={2} maxLength={1000} parentClass="mb-0" value={notes}
            onChange={event => setNotes(event.target.value)} />
        </div>
      </section>
      <InvoiceLines {...{ billFirst, lines, setLines, taxInclusive, setTaxInclusive, roundOff, setRoundOff }} />
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white-200 bg-most py-3">
        <div className="text-sm text-secondary-text">Review tax and totals before posting.</div>
        <div className="flex items-center gap-3">
          <kbd className="hidden text-xs text-primary-text sm:inline">Ctrl / ⌘ + Enter</kbd>
          <SubmitButton loading={reviewing} className="min-h-10 normal-case">Review invoice</SubmitButton>
        </div>
      </footer>
    </fieldset>
  </form>;
}

function Composer({ startDispatch, storageKey }) {
  const router = useRouter();
  const [mode, setMode] = useState('DISPATCH');
  const [dispatchId, setDispatchId] = useState(startDispatch);
  const [review, setReview] = useState(null);
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState('');
  const { posting, pending, post, clearPending } = useVoucherPosting('invoice',
    saved => router.replace(`/sales/${saved._id}`),
    message => { setReview(null); setError(message); });
  const busy = posting || reviewing;
  const notice = useRef(null);
  const { userId, companyId } = useUser();
  const settings = useSWR([`${api}/entry?search=`, companyId, userId], read, { shouldRetryOnError: false });
  const dispatch = useSWR(dispatchId && !pending ? [`${api}/dispatches/${encodeURIComponent(dispatchId)}`, storageKey] : null,
    read, { shouldRetryOnError: false, revalidateOnFocus: false });
  const seller = settings.data?.seller;
  const active = mode !== 'DISPATCH' || dispatch.data;
  useEffect(() => {
    if (error) notice.current?.scrollIntoView({ block: 'nearest' });
  }, [error]);

  function changeSource(next) {
    if (busy || review) return;
    if (active && !window.confirm('Clear the current invoice and choose a different source?')) return;
    setError('');
    setDispatchId('');
    setMode(next);
  }

  async function preview(input) {
    if (busy || review || pending) return;
    setReviewing(true);
    setError('');
    try {
      const { data } = await apiClient.post(`${api}/preview`, input);
      if (!data?.previewToken) throw new Error('Missing preview');
      setReview({ input, voucher: data });
    } catch (cause) { setError(getApiErrorMessage(cause, 'Unable to review this invoice. Try again.')); }
    finally { setReviewing(false); }
  }

  return <div className="mx-auto max-w-6xl flex flex-col gap-4 pb-4">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <Link className="text-sm text-secondary-text hover:underline" href="/sales">← Sales register</Link>
        <h1 className="mt-1 text-2xl font-semibold">New sales invoice</h1>
      </div>
      {seller && <div className="text-sm sm:text-right">
        <p className="font-semibold">{seller.name}</p>
        <p className="text-secondary-text">{seller.gstin} · INR</p>
      </div>}
    </header>
    {pending ? <section className={`${panel} flex flex-col gap-3`}>
      <StatusNotice>
        The previous submission has no confirmation. Check the sales register before you start another invoice.
        Retrying sends the exact same request.
      </StatusNotice>
      <p>Invoice dated {formatDate(pending.date)} · {pending.lines.length} lines · {pending.reference || pending.requestId}</p>
      <div className="flex flex-wrap gap-3">
        <SubmitButton type="button" onClick={() => post()} loading={busy}>Retry submission</SubmitButton>
        <button type="button" className={secondary} disabled={busy} onClick={() => {
          if (window.confirm('Have you checked the register? This clears the pending request on this device.')) {
            clearPending();
            setError('');
          }
        }}>Clear after checking register</button>
      </div>
    </section> : <>
      <section className={`${panel} flex flex-col gap-3`}>
        <Choice label="Invoice source" options={sources} value={mode} onChange={key => key !== mode && changeSource(key)} />
        {mode === 'DISPATCH' ? dispatchId ?
          <div className="flex flex-wrap items-center justify-between gap-3">
            {dispatch.error ? <StatusNotice severity="error">{getApiErrorMessage(dispatch.error)}</StatusNotice> :
              dispatch.data ? <div>
                <p className="font-semibold">{[dispatch.data.reference, dispatch.data.salesOrderNumber, dispatch.data.vehicleNo].filter(Boolean).join(' · ')}</p>
                <p className="text-sm text-secondary-text">Stock was issued at dispatch. Posting only records the sale.</p>
              </div> : <p role="status">Loading dispatch…</p>}
            <button type="button" className={secondary} disabled={busy} onClick={() => changeSource(mode)}>Change dispatch</button>
          </div> : <EntryPicker dispatch onSelect={row => setDispatchId(row?._id || '')} /> :
          mode === 'BILL_FIRST' ?
            <StatusNotice>Posting this invoice leaves stock and reservations unchanged. Complete the dispatch separately, then link it to the invoice.</StatusNotice> :
            <p className="text-sm text-secondary-text">Bill services by quantity and rate. Service lines have no stock movement.</p>}
      </section>
      {settings.error && <StatusNotice severity="error">{getApiErrorMessage(settings.error)}</StatusNotice>}
      {active && seller && <InvoiceForm key={dispatchId || mode} billFirst={mode === 'BILL_FIRST'} dispatch={dispatch.data} seller={seller}
        disabled={busy || !!review} reviewing={reviewing} onPreview={preview} />}
      {review && <InvoiceReview review={review} posting={busy} onEdit={() => setReview(null)}
        onPost={separate => post({ ...review.input, ...(separate && { confirmSeparateSale: true }), previewToken: review.voucher.previewToken })} />}
    </>}
    {error && <div ref={notice}><StatusNotice severity="error">{error}</StatusNotice></div>}
  </div>;
}

function NewInvoice() {
  const { canPost } = useSalesAccess();
  const { userId, companyId } = useUser();
  const startDispatch = useSearchParams().get('dispatchId') || '';
  if (!canPost) return <p className="p-4">Sales posting access is required.</p>;
  if (!userId || !companyId) return <p role="status">Loading your company…</p>;
  const storageKey = `sales-entry:${companyId}:${userId}`;
  return <Composer key={`${storageKey}:${startDispatch}`} storageKey={storageKey} startDispatch={startDispatch} />;
}

export default function NewInvoicePage() {
  return <Suspense fallback={<p role="status">Loading invoice…</p>}><NewInvoice /></Suspense>;
}

'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import useSWR, { useSWRConfig } from 'swr';
import { panel, primary, secondary } from '@/app/(app)/sales-orders/ui';
import GovtDocuments from '@/Components/Sales/GovtDocuments';
import SalesDispatchLink from '@/Components/Sales/SalesDispatchLink';
import VoucherAction from '@/Components/Sales/VoucherAction';
import VoucherDocument from '@/Components/Sales/VoucherDocument';
import VoucherJournal from '@/Components/Sales/VoucherJournal';
import useVoucherPosting from '@/Components/Sales/useVoucherPosting';
import SubmitButton from '@/Components/buttons/SubmitButton';
import { kindLabels, money, useSalesAccess } from '@/Components/Sales/shared';
import { voucherToday } from '@/Components/Sales/voucherFormatting.mjs';
import StatusNotice from '@/Components/StatusNotice';
import { useUser } from '@/context/UserContext';
import useAuthz from '@/hooks/useAuthz';
import { apiClient, getApiErrorMessage } from '@/lib/axiosInstance';
import { formatDate, formatDateTime } from '@/utils/date.mjs';

function InvoiceBalance({ voucher }) {
  const { balancePaise, dueDate } = voucher;
  const overdue = balancePaise > 0 && dueDate && dueDate < voucherToday();
  const label = overdue ? 'Overdue' : balancePaise < 0 ? 'Customer credit' : balancePaise > 0 ? 'Outstanding' : 'Settled';
  return <div className="flex flex-wrap items-baseline gap-x-2">
    <span className={`text-sm font-medium ${overdue ? 'text-error' : ''}`}>{label}</span>
    <strong className="text-xl tabular-nums">{money(Math.abs(balancePaise))}</strong>
  </div>;
}

function Related({ voucher }) {
  const { can } = useAuthz();
  const links = [
    [voucher.reversedById, 'View reversal'],
    [voucher.reversalOf, `Original voucher · ${voucher.reversalOfNumber}`],
    [voucher.invoiceId, `Invoice · ${voucher.invoiceNumber}`],
  ].filter(([id]) => id);
  return <section className={`${panel} flex min-w-0 flex-col gap-3 text-sm`}>
    <h2 className="text-base font-semibold">Linked documents</h2>
    <div className="flex flex-wrap gap-2">
      {links.map(([id, title]) => <Link key={title} href={`/sales/${id}`} className={secondary}>{title}</Link>)}
      {voucher.dispatchId && can('dispatch:manage') &&
        <Link href={`/inventory/dispatch/${voucher.dispatchId}`} className={secondary}>Dispatch · {voucher.dispatchReference}</Link>}
    </div>
    {voucher.related?.length ? <ul className="divide-y divide-current/15">
      {voucher.related.map(item => <li key={item._id}>
        <Link className="flex flex-wrap items-center justify-between gap-x-2 py-2 hover:underline" href={`/sales/${item._id}`}>
          <div>
            <p className="font-medium">{item.number} · {kindLabels[item.kind]}</p>
            <p className="text-xs">{formatDate(item.date)}{item.reversedById && ' · Reversed'}</p>
          </div>
          <span className="tabular-nums">{money(item.totals.totalPaise)}</span>
        </Link>
      </li>)}
    </ul> : !links.length && <p>No linked vouchers yet.</p>}
  </section>;
}

function VoucherDetail({ voucher, readOnly, onRefresh }) {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const { canPost, canReverse } = useSalesAccess();
  const [action, setAction] = useState('');
  const [postError, setPostError] = useState('');
  const { post, posting, pending, clearPending } = useVoucherPosting(voucher._id, posted, setPostError);
  const invoice = voucher.kind === 'INVOICE';
  const active = !voucher.reversedById && voucher.kind !== 'REVERSAL';
  const locked = readOnly || posting || pending;
  const canAdjust = active && invoice && canPost && !locked;
  const linked = invoice && voucher.related?.some(row => row.kind !== 'REVERSAL' && !row.reversedById);
  const submitted = voucher.government?.environment === 'production' &&
    [voucher.government.irn, voucher.government.ewb].some(doc => ['PENDING', 'UNKNOWN', 'SUCCESS'].includes(doc?.status));

  function posted(created) {
    setAction('');
    mutate(key => String(Array.isArray(key) ? key[0] : key).startsWith('/api/sales/'));
    router.push(`/sales/${created._id}`);
  }

  return <>
    {pending && <div className="flex flex-col gap-3">
      <StatusNotice>
        {kindLabels[pending.kind]} dated {formatDate(pending.date)} has no confirmation.
        Check the sales register before starting another voucher. Retrying sends the exact same request.
      </StatusNotice>
      <div className="flex flex-wrap gap-2">
        {(pending.kind === 'REVERSAL' ? canReverse : canPost) &&
          <SubmitButton type="button" onClick={() => post()} loading={posting}>Retry submission</SubmitButton>}
        <button type="button" className={secondary} disabled={posting} onClick={() => {
          if (window.confirm('Have you checked the sales register? This clears the pending request on this device.')) {
            clearPending();
            setPostError('');
            setAction('');
          }
        }}>Clear after checking register</button>
      </div>
    </div>}
    {postError && (!action || pending) && <StatusNotice severity="error">{postError}</StatusNotice>}
    <div className="flex flex-wrap items-center justify-between gap-3">
      {invoice && active ? <InvoiceBalance voucher={voucher} /> :
        <p className="font-semibold">{voucher.reversedById && 'Reversed · '}{kindLabels[voucher.kind]}</p>}
      <div className="flex flex-wrap gap-2">
        {canAdjust && <>
          {voucher.balancePaise > 0 && <button type="button" className={primary} onClick={() => setAction('RECEIPT')}>Record receipt</button>}
          {voucher.balancePaise < 0 && <button type="button" className={primary} onClick={() => setAction('REFUND')}>Record refund</button>}
          <button type="button" className={secondary} onClick={() => setAction('CREDIT_NOTE')}>Credit note</button>
          <button type="button" className={secondary} onClick={() => setAction('DEBIT_NOTE')}>Debit note</button>
        </>}
        <button type="button" className={secondary} disabled={readOnly} onClick={() => window.print()}>Print / PDF</button>
      </div>
    </div>
    <VoucherDocument voucher={voucher} />
    {invoice && active && voucher.billFirst && !readOnly && <SalesDispatchLink voucher={voucher} onRefresh={onRefresh} />}
    {['INVOICE', 'CREDIT_NOTE', 'DEBIT_NOTE'].includes(voucher.kind) && !readOnly &&
      <GovtDocuments voucher={voucher} onRefresh={onRefresh} />}
    <div className="grid gap-4 lg:grid-cols-2">
      <section className={`${panel} flex min-w-0 flex-col gap-3`}>
        <h2 className="font-semibold">Journal entry</h2>
        <VoucherJournal journal={voucher.journal} />
        <p className="text-xs">Posted {formatDateTime(voucher.createdAt)} IST</p>
      </section>
      <Related voucher={voucher} />
    </div>
    {active && canReverse && !locked && <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      {submitted ? <p>Reversal is unavailable while the government submission is registered or awaiting confirmation.</p> :
        linked ? <p>Reverse linked payments and notes, starting with the latest, before reversing this invoice.</p> :
        <button type="button" className={`${secondary} text-error`} onClick={() => setAction('REVERSAL')}>Reverse voucher</button>}
    </div>}
    {action && !pending && !readOnly && <VoucherAction kind={action} voucher={voucher}
      onClose={() => { setAction(''); setPostError(''); }} post={post} posting={posting}
      postError={postError} clearPostError={() => setPostError('')} />}
  </>;
}

export default function SalesVoucherPage() {
  const { id } = useParams();
  const { canRead } = useSalesAccess();
  const { companyId, userId } = useUser();
  const path = `/api/sales/${encodeURIComponent(id)}`;
  const { data, error, mutate, isValidating } = useSWR(canRead && id ? [path, companyId, userId] : null,
    async ([url]) => (await apiClient.get(url)).data, { shouldRetryOnError: false });
  return <section className="mx-auto flex max-w-6xl flex-col gap-4 pb-5">
    <nav className="flex flex-wrap items-center justify-between gap-2">
      <Link href="/sales" className={secondary}>← Sales register</Link>
      {canRead && <button type="button" className={secondary} onClick={() => mutate()} disabled={isValidating}>Refresh</button>}
    </nav>
    {!canRead && <StatusNotice>You need Sales read access to view this voucher.</StatusNotice>}
    {error && <StatusNotice severity="error">{getApiErrorMessage(error)}</StatusNotice>}
    {canRead && !data && !error && <p role="status">Loading sales voucher…</p>}
    {canRead && data && <VoucherDetail key={`${id}:${companyId}:${userId}`} voucher={data} readOnly={!!error} onRefresh={() => mutate()} />}
  </section>;
}

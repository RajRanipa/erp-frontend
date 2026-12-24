'use client';

import Dialog from '@/Components/Dialog';
import { useState } from 'react';
import Link from 'next/link';
import CheckBox from '@/Components/inputs/CheckBox';
import StatusNotice from '@/Components/StatusNotice';
import { formatDate } from '@/utils/date.mjs';
import SubmitButton from '@/Components/buttons/SubmitButton';
import VoucherDocument from './VoucherDocument';
import VoucherJournal from './VoucherJournal';
import { money } from './shared';

export default function InvoiceReview({ review, onEdit, onPost, posting }) {
  const { voucher } = review;
  const [separate, setSeparate] = useState(false);
  const matches = voucher.matches || [];
  return <Dialog open title="Review invoice" side="center" size="xl" className="max-h-[95dvh]"
    onClose={posting ? undefined : onEdit} closeOnOverlay={false}
    actions={<div className="flex w-full flex-wrap items-center justify-between gap-2">
      <button type="button" className="rounded-lg border border-white-200 px-3 py-2 text-sm hover:bg-white-100"
        autoFocus disabled={posting} onClick={onEdit}>Edit details</button>
      <SubmitButton type="button" loading={posting} disabled={!!matches.length && !separate} onClick={() => onPost(separate)} className="normal-case">
        Post invoice · {money(voucher.totals.totalPaise)}
      </SubmitButton>
    </div>}>
    {!!matches.length && <StatusNotice>
      <p>Earlier invoices match this customer and these goods. Open the existing invoice to link this dispatch.</p>
      <div className="my-2 flex flex-wrap gap-3">
        {matches.map(m => <Link key={m._id} className="font-semibold underline" href={'/sales/' + m._id}>{m.number} · {formatDate(m.date)}</Link>)}
      </div>
      <CheckBox name="separateSale" label="I checked these invoices. This is a separate sale." checked={separate}
        labelPlacement="inline" onChange={e => setSeparate(e.target.checked)} parent_className="mb-0" />
    </StatusNotice>}
    <p className="mb-3 text-sm">Posting records the sale in the ERP. This step does not submit an e-invoice, an e-way bill or a GST return.</p>
    {review.input.billFirst && <p className="mb-3 text-sm font-medium">Dispatch pending · Stock and reservations will stay unchanged.</p>}
    <VoucherDocument voucher={{ ...voucher, number: 'Draft · Unposted' }} />
    {voucher.journal?.length > 0 && <details className="mt-3">
      <summary className="mb-2 cursor-pointer font-medium">Journal entries</summary>
      <VoucherJournal journal={voucher.journal} />
    </details>}
  </Dialog>;
}

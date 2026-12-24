'use client';

import Link from 'next/link';
import { formatDate } from '@/utils/date.mjs';
import { ledgerLabel } from './voucherFormatting.mjs';
import { kindLabels, money } from './shared';

export const views = {
  register: 'Sales register', pending: 'Awaiting dispatch', outstanding: 'Outstanding bills',
  journal: 'Day book', trial: 'Trial balance', gst: 'GST by HSN / SAC',
};
const metrics = {
  register: [['Taxable sales','taxablePaise'], ['Output GST','taxPaise'], ['Net invoiced','totalPaise'], ['Receivables change','receivablePaise']],
  pending: [['Unlinked bills','count'], ['Taxable sales','taxablePaise'], ['Output GST','taxPaise'], ['Invoice value','totalPaise']],
  outstanding: [['Receivable','debtorPaise'], ['Overdue','overduePaise'], ['Customer credit','creditPaise'], ['Net balance','netPaise']],
  ledger: [['Opening balance','openingPaise'],['Debits','debitPaise'],['Credits','creditPaise'],['Closing balance','closingPaise']],
  gst: [['Taxable sales','taxablePaise'],['CGST','cgstPaise'],['SGST / UTGST','sgstPaise'],['IGST','igstPaise']],
  journal: [['Debits','debitPaise'],['Credits','creditPaise'],['Difference','difference']],
};

const col = (label, read, type) => ({ label, read, type });
const creditDebit = [col('Debit', r => r.debitPaise, 'money'), col('Credit', r => r.creditPaise, 'money')];
const account = col('Account', r => ledgerLabel(r.account));
const head = [col('Date', r => formatDate(r.date)), col('Voucher', r => r.number, 'link')];
const kind = col('Type', r => kindLabels[r.kind]);
const customer = col('Customer', r => r.customer.name, 'customer');
const reference = col('Against', r => r.reversalOfNumber || r.invoiceNumber || '');
const balance = col('Balance', r => r.balancePaise, 'balance');
const register = [...head, kind, customer, reference, col('Mode', r => r.paymentMode || ''),
  col('Taxable', r => r.salesSign * r.totals.taxablePaise, 'money'),
  col('GST', r => r.salesSign * (r.totals.cgstPaise + r.totals.sgstPaise + r.totals.igstPaise), 'money'),
  col('Voucher value', r => (r.salesSign || Math.sign(r.receivablePaise) || 1) * r.totals.totalPaise, 'money'),
  col('Receivables ±', r => r.receivablePaise, 'money')];
const columns = {
  register, pending: [...head, customer, col('Due', r => formatDate(r.dueDate)), col('Invoice value', r => r.totals.totalPaise, 'money')],
  outstanding: [...head, customer, col('Due', r => formatDate(r.dueDate)),
    col('Age', r => r.balancePaise < 0 ? 'Credit' : r.overdueDays ? r.overdueDays + ' days overdue' : 'Current', 'age'),
    col('Invoice value', r => r.totals.totalPaise, 'money'), balance],
  journal: [...head, kind, customer, account, ...creditDebit],
  ledger: [...head, kind, reference, ...creditDebit, balance],
  trial: [account, ...creditDebit, balance],
  gst: [col('HSN / SAC', r => r.hsn), col('GST rate', r => r.gstRate + '%'), col('Taxable', r => r.taxablePaise, 'money'),
    col('CGST', r => r.cgstPaise, 'money'), col('SGST / UTGST', r => r.sgstPaise, 'money'),
    col('IGST', r => r.igstPaise, 'money'), col('Total GST', r => r.taxPaise, 'money'), col('Value before rounding', r => r.totalPaise, 'money')],
};
const numeric = c => ['balance','money'].includes(c.type);
const balanceText = value => money(Math.abs(value)) + (value < 0 ? ' Cr' : value > 0 ? ' Dr' : '');

export function downloadReport(view, rows, name) {
  const fields = columns[view];
  const cell = (column, row) => {
    const value = column.read(row);
    if (numeric(column)) return (value / 100).toFixed(2);
    // Never let user-supplied names or references become spreadsheet formulas.
    const safe = String(value).replace(/^[\s]*[=+\-@]/, match => "'" + match);
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const csv = [fields.map(c => c.label).join(','), ...rows.map(row => fields.map(c => cell(c, row)).join(','))].join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'sales-' + name + '.csv';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Cell({ row, column, openLedger }) {
  const value = column.read(row);
  switch (column.type) {
    case 'link': return <Link href={'/sales/' + row._id} className="font-semibold underline decoration-current/30 underline-offset-4 hover:decoration-current">{value}</Link>;
    case 'customer': return <button type="button" onClick={() => openLedger(row)} title="View customer ledger" className="max-w-64 whitespace-normal text-left hover:underline">{value}</button>;
    case 'age': return <span className={row.overdueDays ? 'font-medium text-error' : ''}>{value}</span>;
    case 'money': return money(value);
    case 'balance': return balanceText(value);
    default: return value || '—';
  }
}

export default function SalesReport({ view, data, openLedger }) {
  const { total, summary, rows } = data;
  const fields = columns[view];
  return <>
    <dl className="grid grid-cols-2 gap-2 lg:flex lg:gap-3">
      {(metrics[view] || metrics.journal).map(([label,key]) => {
        const amount = key === 'difference' ? summary.debitPaise - summary.creditPaise : summary[key];
        return <div key={key} className="min-w-0 flex-1 rounded-xl border border-current/10 bg-most-secondary px-4 py-3">
          <dt className="text-xs font-medium text-primary-text">{label}</dt>
          <dd className={'mt-1 break-words text-lg font-semibold tabular-nums xl:text-xl ' +
            ((key === 'difference' || key === 'overduePaise') && amount ? 'text-error' : '')}>
            {key === 'count' ? total : ['openingPaise','closingPaise'].includes(key) ? balanceText(amount) : money(amount)}
          </dd>
        </div>;
      })}
    </dl>
    {!rows.length ? <div className="rounded-xl border border-dashed border-current/20 p-10 text-center">
      <h2 className="text-base font-semibold">{view === 'pending' ? 'No invoices awaiting dispatch' : 'No matching entries'}</h2>
      <p className="mt-1 text-sm text-primary-text">Check the period and filters, or open a different report.</p>
    </div> : <>
    <ul className="flex flex-col gap-3 sm:hidden">
      {rows.map((row, i) => <li key={i} className="rounded-xl border border-current/15 px-4 py-3 text-sm">
        <dl className="flex flex-col gap-1.5">
          {fields.map(c => <div key={c.label} className="flex items-baseline justify-between gap-3">
            <dt className="shrink-0 text-xs text-primary-text">{c.label}</dt>
            <dd className="min-w-0 break-words text-right tabular-nums">
              <Cell row={row} column={c} openLedger={openLedger} />
            </dd>
          </div>)}
        </dl>
      </li>)}
    </ul>
    <div className="hidden overflow-x-auto rounded-xl border border-current/15 sm:block">
      <table className="w-full whitespace-nowrap text-left text-sm tabular-nums" aria-label={views[view] || 'Customer ledger'}>
        <thead className="bg-most-secondary text-xs font-semibold text-primary-text"><tr>
          {fields.map(c => <th key={c.label} scope="col" className={'px-4 py-3 ' + (numeric(c) ? 'text-right' : '')}>{c.label}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-current/10">
          {rows.map((row, i) => <tr key={i} className="hover:bg-current/5">
            {fields.map(c => <td className={'px-4 py-3 ' + (numeric(c) ? 'text-right' : '')} key={c.label}>
              <Cell row={row} column={c} openLedger={openLedger} />
            </td>)}
          </tr>)}
        </tbody>
      </table>
    </div></>}
  </>;
}

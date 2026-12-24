'use client';

import { QRCodeSVG } from 'qrcode.react';
import { formatDate, formatDateTime } from '@/utils/date.mjs';
import { gstStates, kindLabels, money } from './shared';
import { amountInWords, taxGroups } from './voucherFormatting.mjs';

const small = 'text-xs font-medium text-primary-text print:text-black';
const table = 'w-full text-right text-sm tabular-nums [&_th]:font-medium [&_th]:py-2 [&_td]:py-2.5 [&_tr]:border-b [&_tr]:border-current/15 [&_th+th]:pl-3 [&_td+td]:pl-3';
const paymentLabels = { CASH: 'Cash', BANK: 'Bank', CREDIT: 'Credit' };
const rate = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

function Party({ label, party }) {
  return <div className="min-w-0">
    <p className={small}>{label}</p>
    <h3 className="mt-1 text-base font-semibold">{party.name}</h3>
    <p className="whitespace-pre-line">{party.address}</p>
    {party.gstin
      ? <p className="mt-1">GSTIN <span className="font-medium">{party.gstin}</span></p>
      : <p className="mt-1">Unregistered</p>}
    {party.stateCode && <p>{party.stateCode} · {gstStates[party.stateCode]}</p>}
  </div>;
}

function Registration({ irn, qr }) {
  return <section className="flex flex-wrap items-center justify-between gap-3 border-b border-current/15 pb-3 print:break-inside-avoid">
    <div className="min-w-0 flex-1 basis-44">
      <p className={small}>Invoice reference number</p>
      <p className="font-mono text-xs">{irn.irn}</p>
      <p className={`${small} mt-3`}>Acknowledgement</p>
      <p>{irn.ackNo} · {formatDateTime(irn.ackDate)} IST</p>
    </div>
    {qr ? <QRCodeSVG title="Signed invoice QR code" value={qr} size={176} level="L" marginSize={4} />
      : <p className="text-error">Signed QR unavailable. Check the registration before use.</p>}
  </section>;
}

function Items({ voucher }) {
  const { lines, taxInclusive, seller, placeOfSupply } = voucher;
  const local = seller.stateCode === placeOfSupply;
  return <>
    <ul className="divide-y divide-current/20 md:hidden print:hidden">
      {lines.map((line, index) => <li key={index} className="py-3 tabular-nums">
        <div className="flex flex-wrap justify-between gap-x-3 font-semibold">
          <p>{line.description}</p><p>{money(line.totalPaise)}</p>
        </div>
        <p className={small}>HSN/SAC {line.hsn}</p>
        <p className="my-2">{line.unit === 'value' ? 'Value adjustment' : `${line.quantity} ${line.unit}`} × ₹{rate.format(line.rate)}</p>
        {line.discountPaise > 0 && <p>Discount {line.discountPercent}% · {money(line.discountPaise)}</p>}
        <p>Taxable · {money(line.taxablePaise)}</p>
        {local ? <>
          <p>CGST {line.gstRate / 2}% · {money(line.cgstPaise)}</p>
          <p>SGST / UTGST {line.gstRate / 2}% · {money(line.sgstPaise)}</p>
        </> : <p>IGST {line.gstRate}% · {money(line.igstPaise)}</p>}
      </li>)}
    </ul>
    <div className="hidden overflow-x-auto md:block print:block print:overflow-visible">
      <table className={`${table} min-w-[680px] print:min-w-0`}>
        <caption className="sr-only">Voucher lines in rupees</caption>
        <thead><tr>
          <th className="w-[27%] text-left">Description</th><th>Quantity</th><th>Rate (₹)</th>
          <th>Discount</th><th>Taxable</th><th>GST</th><th>Amount</th>
        </tr></thead>
        <tbody>{lines.map((line, index) => <tr key={index} className="align-top">
          <td className="text-left">
            <p className="font-medium">{line.description}</p>
            <p className={small}>HSN/SAC {line.hsn}</p>
          </td>
          <td>{line.unit === 'value' ? 'Value adjustment' : `${line.quantity} ${line.unit}`}</td>
          <td>{rate.format(line.rate)}</td>
          <td>{line.discountPaise ? <>{money(line.discountPaise)}<p className={small}>{line.discountPercent}%</p></> : '—'}</td>
          <td>{money(line.taxablePaise)}</td>
          <td>{money(line.cgstPaise + line.sgstPaise + line.igstPaise)}<p className={small}>{line.gstRate}%</p></td>
          <td className="font-semibold">{money(line.totalPaise)}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p className={small}>Unit rates {taxInclusive ? 'include' : 'exclude'} GST. All amounts are in INR.</p>
    <div className="hidden overflow-x-auto md:block print:block print:overflow-visible">
      <table className={`${table} min-w-[460px] print:min-w-0`}>
        <caption className="sr-only">Tax breakdown by HSN and SAC</caption>
        <thead><tr>
          <th className="text-left">HSN/SAC</th><th>Taxable value</th>
          {local ? <><th>CGST</th><th>SGST / UTGST</th></> : <th>IGST</th>}
        </tr></thead>
        <tbody>{taxGroups(lines).map(group => <tr key={group.key}>
          <td className="text-left">{group.hsn}</td><td>{money(group.taxablePaise)}</td>
          {local ? <>
            <td>{group.gstRate / 2}% · {money(group.cgstPaise)}</td>
            <td>{group.gstRate / 2}% · {money(group.sgstPaise)}</td>
          </> : <td>{group.gstRate}% · {money(group.igstPaise)}</td>}
        </tr>)}</tbody>
      </table>
    </div>
  </>;
}

export function VoucherTotals({ totals, showTaxes }) {
  const amounts = [
    ['Discount applied', totals.discountPaise],
    ['Taxable value', totals.taxablePaise],
    ['CGST', totals.cgstPaise],
    ['SGST / UTGST', totals.sgstPaise],
    ['IGST', totals.igstPaise],
    ['Round off', totals.roundOffPaise],
  ];
  return <dl className="flex flex-col gap-1 text-sm tabular-nums">
    {showTaxes && amounts.filter(([, value]) => value).map(([label, value]) =>
      <div key={label} className="flex justify-between gap-3"><dt>{label}</dt><dd>{money(value)}</dd></div>)}
    <div className="flex justify-between gap-3 border-t border-current/20 pt-2 text-lg font-semibold">
      <dt>Total</dt><dd>{money(totals.totalPaise)}</dd>
    </div>
  </dl>;
}

export default function VoucherDocument({ voucher }) {
  const {
    kind, number, date, dueDate, customer, seller, shippingAddress, paymentMode, reference,
    dispatchReference, salesOrderNumber, vehicleNo, placeOfSupply, notes, invoiceNumber,
    invoiceDate, reversalOfNumber, lines, totals, reversedById, government,
  } = voucher;
  const goodsOrServices = ['INVOICE', 'CREDIT_NOTE', 'DEBIT_NOTE'].includes(kind);
  const registered = goodsOrServices && government?.irn?.status === 'SUCCESS';
  const token = registered && government.irn.signedQRCode;
  // A version 40 level L symbol holds 2953 bytes. Never truncate a signed token.
  const qr = typeof token === 'string' && /^[\x21-\x7e]{1,2953}$/.test(token) ? token : null;
  const issued = registered && qr && government.environment === 'production';
  const sandbox = government?.environment === 'sandbox';
  const fields = [
    ['Invoice', invoiceNumber && `${invoiceNumber} · ${formatDate(invoiceDate)}`],
    ['Reversal of', reversalOfNumber],
    ['Mode', paymentLabels[paymentMode]],
    ['Payment due', paymentMode === 'CREDIT' && dueDate && formatDate(dueDate)],
    ['Reference', reference],
    ['Sales order', salesOrderNumber],
    ['Dispatch', dispatchReference],
    ['Vehicle', vehicleNo],
    ['E-way bill', government?.ewb?.ewbNo],
    ['E-way bill issued', government?.ewb?.ewbDate && formatDateTime(government.ewb.ewbDate)],
    ['Valid until', government?.ewb?.validTill && formatDateTime(government.ewb.validTill)],
    ['Place of supply', goodsOrServices && placeOfSupply && `${placeOfSupply} · ${gstStates[placeOfSupply]}`],
    ['Reverse charge', goodsOrServices && 'No'],
  ].filter(([, value]) => value);

  return <article id="sales-paper" className="flex flex-col gap-4 rounded-xl border border-current/15 bg-most-secondary p-4 text-sm text-most-secondary-text [overflow-wrap:anywhere] sm:p-6">
    <style jsx global>{`
      @media print {
        @page { size: A4; margin: 12mm; }
        html, body, body *:has(#sales-paper) {
          display: block !important; height: auto !important; min-height: 0 !important;
          overflow: visible !important; padding: 0 !important; border: 0 !important; background: white !important;
        }
        body *:not(:has(#sales-paper), #sales-paper, #sales-paper *) { display: none !important; }
        #sales-paper { display: block; color: black; background: white; border: none; padding: 0; }
        #sales-paper > * + * { margin-top: 3mm; }
        #sales-paper tr, #sales-paper header, #sales-paper footer, #sales-paper dl { break-inside: avoid; }
        #sales-paper table, #sales-paper, #sales-paper p { font-size: 9pt; }
        #sales-paper td, #sales-paper th { padding: 1.7mm 0.8mm; }
      }
    `}</style>
    <header className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-current pb-3">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest">{kind === 'INVOICE' && issued ? 'Tax invoice' : kindLabels[kind]}</p>
        <h1 className="mt-1 text-2xl font-semibold">{number}</h1>
      </div>
      <div className="ml-auto text-right">
        <p className="font-medium">{formatDate(date)}</p>
        {reversedById && <p className="font-semibold uppercase text-error print:text-black">Reversed</p>}
        {goodsOrServices && !issued && <p className="font-semibold">{sandbox && 'TEST · '}Review copy</p>}
      </div>
    </header>
    {registered && <Registration irn={government.irn} qr={qr} />}
    <section className="grid gap-4 sm:grid-cols-2 print:grid-cols-2">
      <Party label="Supplier" party={seller} />
      <Party label="Bill to" party={customer} />
      {shippingAddress && <div className="sm:col-span-2 print:col-span-2">
        <p className={small}>Ship to</p><p className="whitespace-pre-line">{shippingAddress}</p>
      </div>}
    </section>
    {!!fields.length && <dl className="grid grid-cols-2 gap-3 border-y border-current/15 py-3 md:grid-cols-4 print:grid-cols-3">
      {fields.map(([label, value]) => <div key={label}><dt className={small}>{label}</dt><dd className="font-medium">{value}</dd></div>)}
    </dl>}
    {goodsOrServices && <Items voucher={voucher} />}
    <div className="grid gap-4 sm:grid-cols-[1fr_minmax(17rem,40%)] print:grid-cols-2">
      <div>
        <p className={small}>Amount in words</p>
        <p className="font-medium">{amountInWords(totals.totalPaise)}</p>
        {notes && <><p className={`${small} mt-3`}>Narration</p><p className="whitespace-pre-wrap">{notes}</p></>}
      </div>
      <VoucherTotals totals={totals} showTaxes={goodsOrServices} />
    </div>
    <footer className="hidden border-t border-current/20 pt-3 text-right print:block">
      <p>For {seller.name}</p>
      <p className="mt-12">Authorised signatory</p>
    </footer>
  </article>;
}

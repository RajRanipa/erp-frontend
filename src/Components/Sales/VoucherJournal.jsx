import StatusNotice from '@/Components/StatusNotice';
import { money } from './shared';
import { ledgerLabel } from './voucherFormatting.mjs';

export default function VoucherJournal({ journal }) {
  const debits = journal.reduce((sum, row) => sum + row.debitPaise, 0);
  const credits = journal.reduce((sum, row) => sum + row.creditPaise, 0);
  return <div className="flex flex-col gap-2 overflow-x-auto">
    {debits !== credits && <StatusNotice severity="error">The journal is out of balance. Ask your accountant to review this entry.</StatusNotice>}
    <table className="w-full text-right text-sm tabular-nums [&_td]:py-2 [&_td+td]:pl-3">
      <caption className="sr-only">Double-entry journal</caption>
      <thead><tr className="text-xs text-primary-text">
        <th className="pb-2 text-left">Account</th><th className="pb-2">Debit</th><th className="pb-2">Credit</th>
      </tr></thead>
      <tbody>{journal.map((row, index) => <tr key={index} className="border-t border-current/15">
        <td className="text-left">{ledgerLabel(row.account)}</td>
        <td>{row.debitPaise ? money(row.debitPaise) : '—'}</td>
        <td>{row.creditPaise ? money(row.creditPaise) : '—'}</td>
      </tr>)}</tbody>
      <tfoot><tr className="border-t border-current/30 font-semibold">
        <td className="text-left">Total</td><td>{money(debits)}</td><td>{money(credits)}</td>
      </tr></tfoot>
    </table>
  </div>;
}

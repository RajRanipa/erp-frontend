'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { panel, secondary } from '@/app/(app)/sales-orders/ui';
import StatusNotice from '@/Components/StatusNotice';
import SubmitButton from '@/Components/buttons/SubmitButton';
import { useUser } from '@/context/UserContext';
import { apiClient, getApiErrorMessage } from '@/lib/axiosInstance';
import SalesEntryPicker from './SalesEntryPicker';
import { useSalesAccess } from './shared';

const read = async ([url]) => (await apiClient.get(url)).data;

function DispatchChoice({ voucher, onRefresh }) {
  const { userId, companyId } = useUser();
  const [selection, setSelection] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { data: dispatch, isLoading, error: readError } = useSWR(
    selection ? [`/api/sales/dispatches/${encodeURIComponent(selection._id)}`, companyId, userId] : null,
    read, { shouldRetryOnError: false });
  const goods = voucher.lines.filter(line => line.itemId);
  const matches = !readError && dispatch && dispatch._id === selection?._id && dispatch.customerId === voucher.customerId
    && goods.length > 0 && goods.length === dispatch.lines.length
    && goods.every(line => dispatch.lines.some(row => row.itemId === line.itemId
      && row.unit === line.unit && row.quantity === line.quantity));

  async function link() {
    if (!matches || busy) return;
    setBusy(true);
    setError('');
    try {
      await apiClient.post(`/api/sales/${voucher._id}/dispatch`, { dispatchId: dispatch._id });
      await onRefresh();
    } catch (cause) {
      setError(getApiErrorMessage(cause));
    } finally { setBusy(false); }
  }

  return <>
    <p>Choose a completed sales order dispatch for {voucher.customer.name}. Linking uses the existing stock issue.</p>
    {!selection ? <SalesEntryPicker dispatch customerId={voucher.customerId} onSelect={setSelection} /> : <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">{[selection.reference, selection.salesOrderNumber, selection.vehicleNo].filter(Boolean).join(' · ')}</p>
        <button type="button" className={secondary} disabled={busy}
          onClick={() => { setSelection(null); setError(''); }}>Change dispatch</button>
      </div>
      {isLoading && <p role="status">Checking goods and quantities…</p>}
      {(readError || error) && <StatusNotice severity="error">{error || getApiErrorMessage(readError)}</StatusNotice>}
      {dispatch && !readError && <>
        <ul className="divide-y divide-current/15">
          {dispatch.lines.map(line => <li key={line.itemId} className="flex justify-between gap-3 py-2">
            <span>{line.description} · {line.sku}</span>
            <strong className="shrink-0">{line.quantity} {line.unit}</strong>
          </li>)}
        </ul>
        {matches
          ? <SubmitButton type="button" className="w-fit" loading={busy} onClick={link}>Link {dispatch.reference} to {voucher.number}</SubmitButton>
          : <StatusNotice severity="error">The customer, items, quantities and units must match the invoice in full.</StatusNotice>}
      </>}
    </>}
  </>;
}

export default function SalesDispatchLink({ voucher, onRefresh }) {
  const { canPost } = useSalesAccess();
  return <section className={`${panel} flex flex-col gap-3 text-sm`}>
    <h2 className="text-base font-semibold">{voucher.dispatchId ? `Dispatch linked · ${voucher.dispatchReference}` : 'Awaiting dispatch'}</h2>
    {canPost && !voucher.dispatchId && <DispatchChoice voucher={voucher} onRefresh={onRefresh} />}
  </section>;
}

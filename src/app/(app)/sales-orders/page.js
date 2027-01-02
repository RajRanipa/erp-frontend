'use client';

import { formatDate } from '@/utils/date.mjs';
import Link from 'next/link';
import { useState } from 'react';
import useAuthz from '@/hooks/useAuthz';
import { apiClient, getApiErrorMessage } from '@/lib/axiosInstance';
import { endpoint, FulfillmentStatus, OrderStatus, panel, primary, root, secondary, useSalesData } from './ui';

export default function SalesOrders() {
  const { can } = useAuthz();
  const office = can('salesorders:manage');
  const submit = can('salesorders:submit');
  const [view, setView] = useState(null);
  const awaiting = view ?? office;
  const [cursors, setCursors] = useState([]);
  const [testing, setTesting] = useState(null);
  const [testResult, setTestResult] = useState(null);
  const query = new URLSearchParams(awaiting ? { awaiting: '1' } : {});
  if (cursors.length) query.set('cursor', cursors.at(-1));
  const { data, message, mutate } = useSalesData(office || submit ? `${endpoint}?${query}` : null);
  if (!office && !submit) return <p className="p-5">Sales order access is required.</p>;
  const orders = data?.orders || [];
  const testDispatch = can('dispatch:execute');
  async function sendTest(kind) {
    setTesting(kind);
    setTestResult(null);
    try {
      const { data } = await apiClient.post('/api/mobile/push-device/test', { kind });
      const count = data.sent;
      setTestResult({ message: `Firebase accepted the test for ${count} ${count === 1 ? 'device' : 'devices'}.${data.partial ? ' Some devices could not be reached.' : ' Check your phone.'}` });
    } catch (error) {
      setTestResult({ error: true, message: getApiErrorMessage(error, 'Could not send the test notification.') });
    } finally {
      setTesting(null);
    }
  }
  return <div className="space-y-5 flex flex-col gap-3">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-2xl font-semibold">{office ? 'Sales Orders' : 'My Sales Orders'}</h1>
        <p className="mt-1 text-sm">Confirmed customer orders and their dispatch status.</p></div>
      {submit && <Link href={`${root}/create`} className={primary}>New sales order</Link>}
    </header>
    {office && <details className={panel}>
      <summary className="cursor-pointer text-sm font-semibold">Test phone notifications</summary>
      <p className="mt-2 text-sm">Sends to your opted-in phones only. No order is created and stock is not changed.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={`${secondary} disabled:opacity-50`} disabled={testing !== null} onClick={() => sendTest('sales')}>
          {testing === 'sales' ? 'Sending…' : 'Send test sales order alert'}
        </button>
        <button type="button" className={`${secondary} disabled:opacity-50`} disabled={testing !== null || !testDispatch} onClick={() => sendTest('dispatch')}>
          {testing === 'dispatch' ? 'Sending…' : 'Send test dispatch alert'}
        </button>
      </div>
      {!testDispatch && <p className="mt-2 text-sm">A dispatch test requires Dispatch execution access on this account.</p>}
      {testResult && <p role={testResult.error ? 'alert' : 'status'} className={`mt-2 text-sm ${testResult.error ? 'text-red-500' : ''}`}>{testResult.message}</p>}
    </details>}
    <div className="flex flex-wrap justify-between gap-3">
      <label className="flex items-center gap-2 text-sm">Show <select value={awaiting ? 'awaiting' : 'all'} onChange={event => { setView(event.target.value === 'awaiting'); setCursors([]); }} className="min-h-10 rounded-lg border border-current/20 bg-transparent px-2">
        <option value="awaiting">Orders with quantity to assign</option><option value="all">All orders</option>
      </select></label>
      <button type="button" className={secondary} onClick={() => mutate()}>Refresh</button>
    </div>
    {message && <p role="alert" className="text-red-500">{message}</p>}
    {!data && !message && <p role="status">Loading sales orders…</p>}
    {data && !orders.length && <p className={panel}>No sales orders match this view.</p>}
    <ul className="space-y-3 flex flex-col gap-3">{orders.map(order => <li key={order._id}>
      <Link href={`${root}/${order._id}`} className={`${panel} flex flex-wrap items-center justify-between gap-3 hover:bg-current/5`}>
        <div><p className="text-xs font-medium">{order.number}</p><h2 className="text-lg font-semibold">{order.customerName}</h2>
          <p className="text-sm">{order.lines.length} product {order.lines.length === 1 ? 'line' : 'lines'}{order.requestedDispatchDate ? ` · Requested ${formatDate(order.requestedDispatchDate)}` : ''}</p></div>
        <div className="grid justify-items-start gap-1 sm:justify-items-end"><OrderStatus order={order} />
          <FulfillmentStatus status={order.fulfillmentStatus} />
          {order.status === 'CONFIRMED' && !order.customerReady && <span className="text-xs text-amber-700 dark:text-amber-300">Customer setup needed</span>}
        </div>
      </Link>
    </li>)}</ul>
    {(cursors.length > 0 || data?.nextCursor) && <nav aria-label="Sales order pages" className="flex gap-2">
      <button type="button" className={`${secondary} disabled:opacity-50`} disabled={!cursors.length} onClick={() => setCursors(current => current.slice(0, -1))}>Previous</button>
      <button type="button" className={`${secondary} disabled:opacity-50`} disabled={!data?.nextCursor} onClick={() => setCursors(current => [...current, data.nextCursor])}>Next</button>
    </nav>}
  </div>;
}

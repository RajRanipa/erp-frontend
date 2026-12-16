'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient, getApiErrorMessage } from '@/lib/axiosInstance';

export const dispatchPath = '/inventory/dispatch';
export const ordersEndpoint = '/api/dispatch/orders';
export const actionClass = 'inline-flex min-h-10 items-center justify-center rounded-lg border border-current/20 px-3 py-2 text-sm font-medium transition hover:bg-current/5 focus-visible:outline-2';
export const panelClass = 'rounded-xl border border-current/15 p-4 sm:p-5';

export function useDispatchData(path, allowed, poll = false) {
  const [value, setValue] = useState(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!allowed || !path) return;
    const controller = new AbortController();
    let pending = false;
    async function load() {
      if (pending || controller.signal.aborted) return;
      pending = true;
      try {
        const { data } = await apiClient.get(path, { signal: controller.signal });
        if (!controller.signal.aborted) { setValue({ path, data }); setError(''); }
      } catch (cause) {
        if (!controller.signal.aborted) setError(getApiErrorMessage(cause, 'Could not load dispatch data.'));
      } finally { pending = false; }
    }
    const checkVisible = () => { if (!document.hidden) load(); };
    load();
    if (!poll) return () => controller.abort();
    const timer = setInterval(checkVisible, 15000);
    document.addEventListener('visibilitychange', checkVisible);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', checkVisible);
    };
  }, [allowed, path, poll, version]);
  return { data: value?.path === path ? value.data : null, error, refresh: () => setVersion(current => current + 1) };
}

export function DispatchBack() {
  return <Link href={dispatchPath} className={`${actionClass} self-start`}>← Dispatch orders</Link>;
}

export function DispatchStatus({ status }) {
  const labels = { ASSIGNED: 'Assigned', COMPLETED: 'Completed', CANCELLED: 'Cancelled' };
  const colors = { ASSIGNED: 'bg-blue-500/15 text-blue-700 dark:text-blue-300', COMPLETED: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300', CANCELLED: 'bg-current/5 text-secondary-text' };
  return <span className={`inline-flex w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${colors[status] || ''}`}>{labels[status] || status}</span>;
}

export const needsScan = line => line.serialTracked !== false;
export const requiredScans = order => (order.lines || []).reduce((sum, line) => sum + (needsScan(line) ? Number(line.quantity || 0) : 0), 0);

export function LoadProgress({ scanned, total, label = 'Loading progress' }) {
  if (scanned == null) return <p className="text-sm text-secondary-text">Progress unavailable</p>;
  const percent = total > 0 ? Math.min(100, Math.floor(scanned * 100 / total)) : 0;
  return <div className="min-w-0 space-y-2">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
      <span className="text-secondary-text">{scanned} / {total} scanned</span>
      <span className="font-semibold tabular-nums">{percent}%</span>
    </div>
    <div role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuetext={`${scanned} of ${total} scanned`} className="h-2 overflow-hidden rounded-full bg-current/10">
      <div className="h-full rounded-full bg-teal-500 motion-safe:transition-[width]" style={{ width: `${percent}%` }} />
    </div>
  </div>;
}

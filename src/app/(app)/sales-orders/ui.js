'use client';

import useSWR from 'swr';
import { apiClient, getApiErrorMessage } from '@/lib/axiosInstance';

export const endpoint = '/api/sales-orders';
export const root = '/sales-orders';
export const panel = 'rounded-xl border border-current/15 p-4 sm:p-5';
export const secondary = 'inline-flex min-h-10 items-center rounded-lg border border-current/20 px-3 text-sm hover:bg-current/5';
export const primary = 'inline-flex min-h-10 items-center rounded-lg bg-teal-700 px-3 text-sm font-semibold text-white hover:bg-teal-800';

const fetcher = async path => (await apiClient.get(path)).data;
export function useSalesData(path) {
  const result = useSWR(path, fetcher, { shouldRetryOnError: false });
  return { ...result, message: result.error ? getApiErrorMessage(result.error) : '' };
}

export function salesRequestId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), value => value.toString(16).padStart(2, '0')).join('');
}

export const statuses = {
  CONFIRMED: 'Confirmed · Awaiting dispatch', DISPATCH_ASSIGNED: 'Dispatch assigned',
  PARTIALLY_DISPATCHED: 'Partially dispatched', DISPATCHED: 'Dispatched', CANCELLED: 'Cancelled',
};

export function OrderStatus({ order }) {
  const done = order.status === 'DISPATCHED';
  return <span className={`inline-flex w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${done ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-current/10'}`}>
    {statuses[order.status] || order.status || 'Confirmed'}
  </span>;
}

const fulfillmentLabels = {
  AVAILABLE: 'Available',
  NEEDS_PACKING: 'Needs packing',
  IN_PRODUCTION_QUEUE: 'Queued for production',
  IN_PRODUCTION: 'In production',
  NEEDS_PRODUCTION_PLANNING: 'Needs production',
};

export function FulfillmentStatus({ status }) {
  if (!fulfillmentLabels[status]) return null;
  const color = status === 'AVAILABLE' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
    : status === 'IN_PRODUCTION_QUEUE' ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
    : status === 'IN_PRODUCTION' ? 'bg-purple-500/15 text-purple-700 dark:text-purple-300'
    : status === 'NEEDS_PRODUCTION_PLANNING' ? 'bg-orange-500/15 text-orange-800 dark:text-orange-300'
    : 'bg-amber-500/15 text-amber-800 dark:text-amber-300';
  return <span className={`inline-flex w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${color}`}>
    {fulfillmentLabels[status]}
  </span>;
}

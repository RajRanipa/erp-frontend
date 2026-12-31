'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import StatusNotice from '@/Components/StatusNotice';
import Table from '@/Components/layout/Table';
import useAuthz from '@/hooks/useAuthz';
import { axiosInstance, getApiErrorMessage } from '@/lib/axiosInstance';
import { formatDateTime } from '@/utils/date.mjs';
import { mixingGradeLabel, mixingWeight } from '../../lib/mixing';
import ChoppingStockForm from '../ChoppingStockForm';

const path = '/api/manufacturing/chopping-batches';
const permissions = ['production:read', 'production:create', 'inventory:read', 'items:read', 'warehouses:read'];

async function fetchPending([url, cursor]) {
  const { data } = await axiosInstance.get(url, {
    params: { status: 'PENDING_INPUT_RECONCILIATION', limit: 30, cursor: cursor || undefined },
    skipGlobalLoading: true,
  });
  return data;
}

export default function ReconcileChoppingPage() {
  const { can } = useAuthz();
  const allowed = can(permissions);
  const [pages, setPages] = useState(['']);
  const [batch, setBatch] = useState(null);
  const { data, error, isLoading, mutate } = useSWR(allowed ? [path, pages.at(-1)] : null, fetchPending);
  const columns = useMemo(() => [
    { key: 'batchNo', header: 'Batch', render: row => (
      <button type="button" className="text-action hover:underline" onClick={() => setBatch(row)}>{row.batchNo}</button>
    ) },
    { key: 'createdAt', header: 'Recorded (IST)', render: row => formatDateTime(row.createdAt) },
    { key: 'sourceType', header: 'Material', render: row => row.sourceType === 'NC_ROLL' ? 'NC roll' : 'ET' },
    { key: 'grade', header: 'Grade', render: row => mixingGradeLabel(row.grade) },
    { key: 'outputWeightKg', header: 'Weight after chopping', render: row => mixingWeight(row.outputWeightKg) },
  ], []);

  return <div className="space-y-4">
    <Link className="text-action hover:underline" href="/manufacturing/chopping">Back to chopping</Link>
    <h1 className="text-xl font-semibold">Reconcile chopping stock</h1>
    {!allowed ? <StatusNotice>Production and inventory access is required to reconcile chopping stock.</StatusNotice>
      : batch ? <>
        <button className="btn-border" type="button" onClick={() => setBatch(null)}>Back to pending batches</button>
        <ChoppingStockForm key={batch._id} pendingBatch={batch} onPosted={() => { setBatch(null); void mutate(); }} />
      </> : <>
        <p className="text-sm text-secondary-text">Select a batch to record the stock used and receive the weighed chopped fibre.</p>
        {error ? <StatusNotice severity="error">{getApiErrorMessage(error, 'Unable to load pending batches.')} <button
          type="button" className="underline" onClick={() => void mutate()}>Retry</button></StatusNotice>
          : <Table data={data?.batches || []} rowKey={row => row._id} columns={columns} sortable={false} pagination={false}
            loading={isLoading} emptyMessage="No batches awaiting stock reconciliation." />}
        <div className="flex gap-2">
          {pages.length > 1 && <button type="button" className="btn-border" onClick={() => setPages(p => p.slice(0, -1))}>Previous</button>}
          {data?.nextCursor && <button type="button" className="btn-border" onClick={() => setPages(p => [...p, data.nextCursor])}>Next</button>}
        </div>
      </>}
  </div>;
}

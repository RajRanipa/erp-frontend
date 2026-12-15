'use client';

import { useEffect, useState } from 'react';
import CustomInput from '@/Components/inputs/CustomInput';
import Table from '@/Components/layout/Table';
import { getApiErrorMessage } from '@/lib/axiosInstance';
import BatchComposition from './BatchComposition';
import { todayInIndia } from '../lib/formatters';
import { getDailyMixingReport } from '../lib/manufacturingApi';
import { mixingGradeLabel, mixingWeight } from '../lib/mixing';

function CompositionCount({ count, weight }) {
  return (
    <>
      <p className="font-medium tabular-nums">{count}</p>
      <p className="whitespace-nowrap text-xs text-secondary-text">{mixingWeight(weight)}</p>
    </>
  );
}

const columns = [
  { key: 'grade', header: 'Mix grade', render: row => <span className="whitespace-nowrap">{mixingGradeLabel(row.grade)}</span> },
  { key: 'materials', header: 'Composition per batch', render: row => <BatchComposition materials={row.materials} /> },
  { key: 'mixedCount', header: 'Mixed', align: 'right', render: row => <CompositionCount count={row.mixedCount} weight={row.mixedKg} /> },
  { key: 'fedCount', header: 'Fed', align: 'right', render: row => <CompositionCount count={row.fedCount} weight={row.fedKg} /> },
  { key: 'pendingCount', header: 'Feed not recorded', align: 'right' },
];

function compositionKey(row) {
  return JSON.stringify([row.grade, row.materials.map(material => [material.itemId, material.weightKg])]);
}

export default function DailyMixingReport({ date, onDateChange, refreshKey }) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!date) return undefined;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    getDailyMixingReport(date, controller.signal)
      .then(result => { if (!controller.signal.aborted) setReport(result); })
      .catch(err => {
        if (!controller.signal.aborted) setError(getApiErrorMessage(err, 'Unable to load the daily report.'));
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [date, refreshKey, retry]);

  const dailyReport = report?.date === date && !loading && !error ? report : null;
  const totals = dailyReport?.totals;

  return (
    <section aria-label="Daily mixing and furnace feed report" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <CustomInput type="date" name="mixing-report-date" label="Report date (IST)" value={date}
          max={todayInIndia()} onChange={event => onDateChange(event.target.value)} parent_className="mb-0 max-w-64" />
        {date !== todayInIndia() ? (
          <button type="button" className="btn-border" onClick={() => onDateChange(todayInIndia())}>Today</button>
        ) : null}
      </div>
      {date && !error ? (
        <>
          {totals ? (
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-color-100 p-3">
                <dt className="text-sm text-secondary-text">Batches mixed</dt>
                <dd className="text-xl font-semibold tabular-nums">{totals.mixedCount}</dd>
                <dd className="text-sm text-secondary-text">{mixingWeight(totals.mixedKg)}</dd>
              </div>
              <div className="rounded-lg border border-color-100 p-3">
                <dt className="text-sm text-secondary-text">Batches fed</dt>
                <dd className="text-xl font-semibold tabular-nums">{totals.fedCount}</dd>
                <dd className="text-sm text-secondary-text">{mixingWeight(totals.fedKg)}</dd>
              </div>
              <div className="rounded-lg border border-color-100 p-3">
                <dt className="text-sm text-secondary-text">Feed not recorded by end of day</dt>
                <dd className="text-xl font-semibold tabular-nums">{totals.pendingCount}</dd>
              </div>
            </dl>
          ) : null}
          <Table columns={columns} data={dailyReport?.groups || []} rowKey={compositionKey}
            loading={loading || report?.date !== date} pagination={false} sortable={false}
            emptyMessage="No mixing or furnace feed recorded for this date." />
        </>
      ) : null}
      {!date ? <p className="text-sm text-secondary-text">Choose a date to view the report.</p> : null}
      {date && error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-error/30 bg-error/5 p-3 text-sm">
          <p className="text-error">{error}</p>
          <button type="button" className="btn-border" onClick={() => setRetry(current => current + 1)}>Retry</button>
        </div>
      ) : null}
    </section>
  );
}

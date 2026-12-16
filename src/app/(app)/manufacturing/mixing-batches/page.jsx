'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Dialog from '@/Components/Dialog';
import StatusNotice from '@/Components/StatusNotice';
import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';
import CustomInput from '@/Components/inputs/CustomInput';
import SelectInput from '@/Components/inputs/SelectInput';
import Table from '@/Components/layout/Table';
import { Toast } from '@/Components/toast';
import useAuthz from '@/hooks/useAuthz';
import { getApiErrorMessage } from '@/lib/axiosInstance';
import DailyMixingReport from '../components/DailyMixingReport';
import FurnaceFeedForm from '../components/FurnaceFeedForm';
import MixingBatchForm from '../components/MixingBatchForm';
import { todayInIndia } from '../lib/formatters';
import { getMixingBatches } from '../lib/manufacturingApi';
import { MIXING_GRADES, mixingDateTime, mixingGradeLabel, mixingMaterialName, mixingWeight } from '../lib/mixing';

const PAGE_SIZE = 20;
const ALL = 'ALL';
const DEFAULT_FILTERS = { campaign: ALL, grade: ALL, search: '', page: 1 };

function BatchDetails({ batch, mayOpenCampaign, mayOpenInventory, onClose }) {
  if (!batch) return <Dialog open={false} />;
  return (
    <Dialog open onClose={onClose} title={`Batch ${batch.batchNo}`} size="md" side="center" dialogHight="max-h-[78vh]">
      <div className="space-y-4">
        <dl className="grid gap-x-5 gap-y-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-secondary-text">Campaign</dt>
            <dd className="font-medium text-primary-text">
              {mayOpenCampaign && batch.campaignId ? (
                <Link className="text-action hover:underline" href={`/manufacturing/campaigns/${batch.campaignId}`}>
                  {batch.campaign?.name || 'Open Campaign'}
                </Link>
              ) : batch.campaign?.name || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-secondary-text">Mixed (IST)</dt>
            <dd className="font-medium text-primary-text">{mixingDateTime(batch)}</dd>
          </div>
          <div>
            <dt className="text-secondary-text">Fed (IST)</dt>
            <dd className="font-medium text-primary-text">
              {batch.feed ? mixingDateTime(batch.feed) : 'Feed not recorded'}
            </dd>
          </div>
          <div>
            <dt className="text-secondary-text">Grade</dt>
            <dd className="font-medium text-primary-text">{mixingGradeLabel(batch.grade)}</dd>
          </div>
          <div>
            <dt className="text-secondary-text">Total weighed</dt>
            <dd className="font-medium text-primary-text">{mixingWeight(batch.totalKg)}</dd>
          </div>
          <div>
            <dt className="text-secondary-text">Material warehouse</dt>
            <dd className="font-medium text-primary-text">{batch.warehouse?.name || '—'}</dd>
          </div>
          <div>
            <dt className="text-secondary-text">Stock issue</dt>
            <dd className="font-medium text-primary-text">
              {batch.inventoryTransactionId && mayOpenInventory ? (
                <Link className="text-action hover:underline" href={`/inventory/movements?transactionId=${batch.inventoryTransactionId}`}>
                  {batch.inventoryTransactionNo || 'View stock issue'}
                </Link>
              ) : batch.inventoryTransactionId ? 'Posted' : 'No issue recorded'}
            </dd>
          </div>
          {batch.inventoryReversalTransactionId && <div>
            <dt className="text-secondary-text">Stock reversal</dt>
            <dd className="font-medium text-primary-text">{mayOpenInventory ? (
              <Link className="text-action hover:underline" href={`/inventory/movements?transactionId=${batch.inventoryReversalTransactionId}`}>
                {batch.inventoryReversalTransactionNo || 'View stock reversal'}
              </Link>
            ) : 'Stock restored'}</dd>
          </div>}
        </dl>
        {batch.active === false ? (
          <p className="rounded-lg border border-error/30 bg-error/5 p-3 text-sm text-error">
            Voided{batch.voidReason ? `: ${batch.voidReason}` : ''}
          </p>
        ) : null}
        <div>
          <h3 className="mb-2 font-medium text-primary-text">Actual material weights</h3>
          <Table
            columns={[
              {
                key: 'name', header: 'Material', render: row => (
                  <>
                    <span className="font-medium">{mixingMaterialName(row)}</span>
                    {row.sku ? <span className="block text-xs text-secondary-text">{row.sku}</span> : null}
                  </>
                ),
              },
              { key: 'weightKg', header: 'Weight', align: 'right', render: row => mixingWeight(row.weightKg) },
            ]}
            data={batch.materials || []}
            rowKey={row => row.itemId}
            pagination={false}
            sortable={false}
            emptyMessage="No material weights were found."
          />
        </div>
        {batch.actualShortsKg > 0 || batch.approvedShortsKg != null ? (
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-secondary-text">
            <span>Shot used <strong className="text-primary-text">{mixingWeight(batch.actualShortsKg)}</strong></span>
            {batch.approvedShortsKg != null ? (
              <span>Manager’s Shot quantity <strong className="text-primary-text">{mixingWeight(batch.approvedShortsKg)}</strong></span>
            ) : null}
          </div>
        ) : null}
        {batch.note ? <p className="whitespace-pre-wrap break-words text-sm">{batch.note}</p> : null}
      </div>
    </Dialog>
  );
}

export default function MixingBatchesPage() {
  const { can } = useAuthz();
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [searchText, setSearchText] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [selected, setSelected] = useState(null);
  const [view, setView] = useState('report');
  const [reportDate, setReportDate] = useState(todayInIndia);
  const [editor, setEditor] = useState(null);
  const draftNumber = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters(current => current.search === searchText.trim() ? current : { ...current, search: searchText.trim(), page: 1 });
    }, 250);
    return () => clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    getMixingBatches({
      campaignId: filters.campaign === ALL ? undefined : filters.campaign,
      grade: filters.grade === ALL ? undefined : filters.grade,
      search: filters.search || undefined,
      page: filters.page,
      limit: PAGE_SIZE,
    }, controller.signal)
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(err => {
        if (!controller.signal.aborted) setError(getApiErrorMessage(err, 'Unable to load mixing batches.'));
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [filters, reload]);

  const campaignOptions = useMemo(() => {
    const campaigns = new Map();
    for (const campaign of [data?.activeCampaign, ...(data?.campaigns || []), ...(data?.batches || []).map(row => row.campaign)]) {
      if (campaign?._id && !campaigns.has(campaign._id)) campaigns.set(campaign._id, campaign);
    }
    return [
      { value: ALL, label: 'All campaigns' },
      ...Array.from(campaigns.values(), campaign => ({ value: campaign._id, label: campaign.name })),
    ];
  }, [data]);

  const columns = useMemo(() => [
    {
      key: 'batchNo', header: 'Batch',
      render: row => (
        <>
          <button type="button" className="font-medium text-action hover:underline" onClick={() => setSelected(row)}>{row.batchNo}</button>
          {row.active === false ? <p className="text-xs text-error">Voided</p> : null}
        </>
      ),
    },
    { key: 'at', header: 'Mixed (IST)', render: row => mixingDateTime(row) },
    {
      key: 'feed', header: 'Fed (IST)',
      render: row => row.feed ? mixingDateTime(row.feed) : row.active === false ? '—' : 'Feed not recorded',
    },
    { key: 'campaign', header: 'Campaign', render: row => row.campaign?.name || '—' },
    { key: 'grade', header: 'Grade', render: row => mixingGradeLabel(row.grade) },
    { key: 'totalKg', header: 'Total weighed', align: 'right', render: row => mixingWeight(row.totalKg) },
    { key: 'actualShortsKg', header: 'Shot used', align: 'right', render: row => mixingWeight(row.actualShortsKg) },
  ], []);

  const activeCampaign = data?.activeCampaign;
  const mayRecord = can(['production:read', 'production:create']);
  const batches = data?.batches || [];
  const pages = Math.max(1, data?.pagination?.pages || 1);
  const page = data?.pagination?.page || filters.page;
  const filtersActive = filters.campaign !== ALL || filters.grade !== ALL || Boolean(searchText);
  const clearFilters = () => {
    setSearchText('');
    setFilters(DEFAULT_FILTERS);
  };
  const closeEditor = useCallback(() => setEditor(current => current && { ...current, open: false }), []);

  function openEditor(type) {
    if (type === 'mix' && !activeCampaign) return;
    setEditor({ key: ++draftNumber.current, type, open: true, campaign: activeCampaign });
  }

  function onSaved(result) {
    const message = editor.type === 'mix'
      ? 'Mixing batch recorded and stock issued'
      : `${result.fedCount} ${result.fedCount === 1 ? 'batch' : 'batches'} marked as fed`;
    Toast.success(message);
    closeEditor();
    setReportDate(result.date || todayInIndia());
    setView('report');
    setReload(value => value + 1);
  }

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-8 flex flex-col gap-3">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-xl font-semibold">Mixing Batches</h1>
        {mayRecord ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-border" disabled={!activeCampaign || editor?.open}
              onClick={() => openEditor('mix')}>Record mix</button>
            <button type="button" className="btn-primary" disabled={editor?.open}
              onClick={() => openEditor('feed')}>Record furnace feed</button>
          </div>
        ) : null}
      </header>
      {!loading && !error && mayRecord && !activeCampaign ? (
        <StatusNotice>Start a campaign to record a new mix.</StatusNotice>
      ) : null}

      <div className="flex flex-wrap gap-2" role="group" aria-label="Mixing Batches view">
        <button type="button" className={view === 'report' ? 'btn-primary' : 'btn-border'} aria-pressed={view === 'report'}
          onClick={() => setView('report')}>Daily report</button>
        <button type="button" className={view === 'history' ? 'btn-primary' : 'btn-border'} aria-pressed={view === 'history'}
          onClick={() => setView('history')}>Batch history</button>
      </div>

      {view === 'report' ? (
        <DailyMixingReport date={reportDate} onDateChange={setReportDate} refreshKey={reload} />
      ) : (
        <section aria-label="Mixing batch history" className="space-y-4">
          <div className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(14rem,1fr)_minmax(12rem,1fr)_10rem_auto]">
            <CustomInput name="mixing-batch-search" label="Find batches" placeholder="Batch ID or material" maxLength={80}
              value={searchText} onChange={event => setSearchText(event.target.value)} parent_className="mb-0" />
            <AdaptiveSelectInput name="mixing-batch-campaign" label="Campaign" value={filters.campaign} options={campaignOptions}
              onChange={event => setFilters(current => ({ ...current, campaign: event.target.value || ALL, page: 1 }))}
              parent_className="mb-0" />
            <SelectInput name="mixing-batch-grade" label="Grade" value={filters.grade} options={[{ value: ALL, label: 'All grades' }, ...MIXING_GRADES]}
              onChange={event => setFilters(current => ({ ...current, grade: event.target.value || ALL, page: 1 }))}
              parent_className="mb-0" />
            {filtersActive ? <button type="button" className="btn-border justify-self-start" onClick={clearFilters}>Clear filters</button> : null}
          </div>

          {error ? (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-error/30 bg-error/5 p-3 text-sm">
              <p className="text-error">{error}</p>
              <button type="button" className="btn-border" onClick={() => setReload(value => value + 1)}>Retry</button>
            </div>
          ) : (
            <div className="space-y-2">
              <Table columns={columns} data={batches} rowKey={row => row._id} loading={loading}
                pagination={false} sortable={false} emptyMessage="No mixing batches found." />
              {pages > 1 || page > 1 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span aria-live="polite">Page {page} of {pages}</span>
                  <div className="flex gap-2">
                    <button type="button" className="btn-border" disabled={loading || page <= 1}
                      onClick={() => setFilters(current => ({ ...current, page: current.page - 1 }))}>Previous</button>
                    <button type="button" className="btn-border" disabled={loading || page >= pages}
                      onClick={() => setFilters(current => ({ ...current, page: current.page + 1 }))}>Next</button>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </section>
      )}

      <BatchDetails batch={selected} mayOpenCampaign={can('campaigns:read')} mayOpenInventory={can('inventory:read')} onClose={() => setSelected(null)} />
      {editor?.type === 'mix' && mayRecord ? (
        <MixingBatchForm key={editor.key} campaign={editor.campaign} open={editor.open} onClose={closeEditor} onSaved={onSaved} />
      ) : null}
      {editor?.type === 'feed' && mayRecord ? (
        <FurnaceFeedForm key={editor.key} open={editor.open} onClose={closeEditor} onSaved={onSaved} />
      ) : null}
    </div>
  );
}

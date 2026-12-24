'use client';

import { formatDisplayName } from '@/utils/displayName.mjs';
import { formatDate, formatDateTime, formatTime } from '@/utils/date.mjs';

import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';
import BaseDatePicker from '@/Components/inputs/BaseDatePicker';
import Table from '@/Components/layout/Table';
import useAuthz from '@/hooks/useAuthz';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import CampaignOperations from '../../components/CampaignOperations';
import CampaignStatusBadge from '../../components/CampaignStatusBadge';
import { formatWeight, specificationText, todayInIndia } from '../../lib/formatters';
import {
  getAllCampaignProductionRecords,
  getCampaign,
  getCampaignProductionReport,
} from '../../lib/manufacturingApi';
import Loading from '@/Components/Loading';

const DAY_SHIFT_START = formatTime('07:30');
const NIGHT_SHIFT_START = formatTime('19:30');
const SHIFT_OPTIONS = [
  { value: 'DAY', label: `Day · ${DAY_SHIFT_START}–${NIGHT_SHIFT_START}` },
  { value: 'NIGHT', label: `Night · ${NIGHT_SHIFT_START}–${DAY_SHIFT_START}` },
];

const QUALITY_OPTIONS = [
  { value: 'ALL', label: 'All quality statuses' },
  { value: 'OK', label: 'Accepted only' },
  { value: 'REJECTED', label: 'Rejected only' },
];

const CAMPAIGN_VIEWS = [
  { key: 'production-plan', label: 'Production plan' },
  { key: 'run-summary', label: 'Run summary' },
  { key: 'shift-report', label: 'Shift report' },
];

function SummaryCard({ label, value, detail, accent = '', loading = false }) {
  return (
    <article className="rounded-xl border border-color-100 bg-most-secondary/50 overflow-clip">
      {loading && <Loading variant="skeleton" className="h-[108px] bg-secondary" />}
      {!loading && <div className="p-4">
        <p className="text-xs font-semibold uppercase tracking-widest text-white-500">{label}</p>
        <p className={`mt-2 text-2xl font-semibold ${accent}`}>{value}</p>
        <p className="mt-1 text-xs text-white-500">{detail}</p>
      </div>}
    </article>
  );
}

function QualityBadge({ accepted }) {
  return accepted ? (
    <span className="inline-flex rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-xs font-semibold text-emerald-400">Accepted</span>
  ) : (
    <span className="inline-flex rounded-full border border-red-500/40 bg-red-500/10 px-2 py-1 text-xs font-semibold text-red-400">Rejected</span>
  );
}

function InventoryBadge({ status }) {
  const styles = status === 'POSTED'
    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
    : status === 'NOT_APPLICABLE'
      ? 'border-white-200 bg-white-100 text-white-500'
      : 'border-amber-500/40 bg-amber-500/10 text-amber-300';
  return <span className={`inline-flex rounded-full border px-2 py-1 text-xs ${styles}`}>{String(status || 'PENDING').replaceAll('_', ' ')}</span>;
}

function ItemIdentity({ record }) {
  return (
    <div>
      <p className="font-medium">{formatDisplayName(record.item?.name) || 'Unmapped product'}</p>
      <p className="text-xs text-white-500">{record.family?.name || 'Unknown family'}</p>
      <p className="text-xs text-white-500">{record.item?.sku || 'UNMAPPED'}</p>
    </div>
  );
}

const PRODUCTION_COLUMNS = [
  {
    key: 'manufactured_at',
    header: 'Manufactured at',
    className: 'whitespace-nowrap px-4 py-3 text-sm',
    render: row => formatDateTime(row.at),
  },
  {
    key: 'item',
    header: 'Item',
    className: 'px-4 py-3',
    render: row => <ItemIdentity record={row} />,
  },
  {
    key: 'specification',
    header: 'Specification',
    className: 'max-w-sm px-4 py-3',
    render: row => specificationText(row),
  },
  {
    key: 'serial_no',
    header: 'Serial no.',
    className: 'px-4 py-3 font-mono text-sm',
    render: row => row.serialNo
      ? row.serialNo
      : '—',
  },
  {
    key: 'weight',
    header: 'Weight',
    className: 'whitespace-nowrap px-4 py-3 text-right font-semibold',
    render: row => formatWeight(row.weightKg),
  },
  {
    key: 'quality',
    header: 'Quality',
    className: 'px-4 py-3',
    render: row => <QualityBadge accepted={row.statusOk} />,
  },
  {
    key: 'source',
    header: 'Source',
    className: 'px-4 py-3 text-sm text-white-500',
    render: row => (
      <div>
        <p>{row.gatewayId} · Scale {row.scaleNo}</p>
        <p className="mt-1 text-xs">{row.recordId}</p>
      </div>
    ),
    group: "Source",
    groupCollapsed: true,
  },
  {
    key: 'inventory',
    header: 'Inventory',
    className: 'px-4 py-3',
    render: row => (
      <div className="flex flex-col items-start">
        <InventoryBadge status={row.inventoryStatus} />
        {row.basePackingNeedsReview && (
          <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">Inner bag unissued at weighing · Check packing history.</p>
        )}
        {(row.packingSelection?.status === 'REVIEW_REQUIRED' || row.packingGroupStatus === 'REVIEW_REQUIRED') && (
          <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
            Review HMI packing · {row.packingTypeCode != null ? `HMI type ${row.packingTypeCode}` : `Choice code ${row.packingChoiceCode ?? '—'}`} · Units per pack {row.unitsPerPack ?? '—'}
            {row.packingGroupError && <span className="block">{row.packingGroupError}</span>}
          </p>
        )}
        {(row.packingGroupStatus === 'READY' || row.packingGroupStatus === 'CLOSED') && (
          <p className="mt-1 text-xs text-secondary-text">
            {row.packingGroupStatus === 'CLOSED' ? 'Outer pack closed' : 'Awaiting outer pack'} · Roll {row.packingMemberNo} of {row.unitsPerPack}
            {row.packingGroupError && <span className="block">{row.packingGroupError}</span>}
          </p>
        )}
        {row.inventoryLastError ? (
          <p className="mt-2 max-w-xs text-xs text-error">{row.inventoryLastError}</p>
        ) : null}
      </div>
    ),
  },
];

const productionRowKey = row => row._id;

export default function CampaignReportPage() {
  const { id } = useParams();
  const { can } = useAuthz();
  const canViewSerials = can('inventory:read');
  const canViewOperations = can(['campaigns:read', 'production:read']);
  const [activeView, setActiveView] = useState('production-plan');
  const view = canViewOperations ? activeView : 'shift-report';
  const showShiftReport = view === 'shift-report';
  const [campaignHeader, setCampaignHeader] = useState(null);
  const [campaignError, setCampaignError] = useState('');
  const productionColumns = useMemo(() => canViewSerials ? PRODUCTION_COLUMNS.map(column =>
    column.key === 'serial_no' ? {
      ...column,
      render: row => row.serialNo
        ? <Link className="text-blue-400 hover:underline" href={`/inventory/serials/${row.serialNo}`}>{row.serialNo}</Link>
        : '—',
    } : column
  ) : PRODUCTION_COLUMNS, [canViewSerials]);
  const [filters, setFilters] = useState(() => ({
    date: todayInIndia(),
    shift: 'DAY',
    quality: 'ALL',
    familyId: '',
  }));
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [individualReport, setIndividualReport] = useState(null);
  const [individualLoading, setIndividualLoading] = useState(false);
  const [individualError, setIndividualError] = useState('');
  const individualRequestRef = useRef(null);

  useEffect(() => {
    if (!id) return undefined;
    const controller = new AbortController();
    setCampaignError('');
    getCampaign(id, controller.signal)
      .then(data => { if (!controller.signal.aborted) setCampaignHeader(data); })
      .catch(err => {
        if (!controller.signal.aborted) setCampaignError(err?.response?.data?.message || 'Unable to load this Campaign.');
      });
    return () => controller.abort();
  }, [id]);

  useEffect(() => {
    if (!id || !showShiftReport) return undefined;
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError('');
    getCampaignProductionReport(id, filters, controller.signal)
      .then(data => { if (active) setReport(data); })
      .catch(err => {
        if (active && err?.code !== 'ERR_CANCELED') setError(err?.response?.data?.message || 'Unable to load this production report');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => {
      active = false;
      controller.abort();
    };
  }, [id, filters, showShiftReport]);

  useEffect(() => () => individualRequestRef.current?.abort(), []);

  const familyOptions = useMemo(() => [
    { value: 'ALL', label: 'All product families' },
    ...(report?.filterOptions?.families || []).map(family => ({
      value: String(family._id),
      label: family.code ? `${family.name} · ${family.code}` : family.name,
    })),
  ], [report?.filterOptions?.families]);

  const updateFilter = (name, value) => {
    individualRequestRef.current?.abort();
    individualRequestRef.current = null;
    setIndividualReport(null);
    setIndividualError('');
    setIndividualLoading(false);
    setFilters(current => ({
      ...current,
      ...(['date', 'shift'].includes(name) ? { familyId: '' } : {}),
      [name]: value === 'ALL' && name === 'familyId' ? '' : value,
    }));
  };

  const campaign = [campaignHeader, report?.campaign].find(row => String(row?._id || '') === id);
  const summary = report?.summary || {};
  const individualRecords = individualReport?.records || [];
  const individualPagination = individualReport?.pagination || {
    total: individualRecords.length,
  };
  const individualRequested = individualLoading || Boolean(individualReport) || Boolean(individualError);

  const loadIndividualRecords = async () => {
    individualRequestRef.current?.abort();
    const controller = new AbortController();
    individualRequestRef.current = controller;
    setIndividualLoading(true);
    setIndividualError('');

    try {
      const data = await getAllCampaignProductionRecords(
        id,
        filters,
        controller.signal,
      );
      if (individualRequestRef.current === controller) {
        setIndividualReport(data);
      }
    } catch (err) {
      if (individualRequestRef.current === controller && err?.code !== 'ERR_CANCELED') {
        setIndividualError(
          err?.response?.data?.message || 'Unable to load individual production records',
        );
      }
    } finally {
      if (individualRequestRef.current === controller) {
        individualRequestRef.current = null;
        setIndividualLoading(false);
      }
    }
  };

  return (
    <div className="mx-auto max-w-[1800px] space-y-5 pb-10 flex flex-col gap-3">
      <header className="overflow-hidden rounded-xl border border-color-100 bg-secondary relative">
      {!campaign && !campaignError && <Loading variant="skeleton" className="h-[120px] bg-secondary" />}
       {(campaign || campaignError) && <div className="flex flex-col gap-4 p-5 sm:p-6 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              {campaign ? <CampaignStatusBadge status={campaign.status} /> : null}
            </div>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight">{campaign?.name || 'Campaign'}</h1>
            {campaign?.remarks ? <p className="mt-1 max-w-3xl text-sm leading-6 text-white-500">{campaign.remarks}</p> : null}
            {campaignError && !campaign ? <p role="alert" className="mt-1 text-sm text-error">{campaignError}</p> : null}
            {campaign ? (
              <p className="mt-2 text-sm text-secondary-text">
                {campaign.status === 'PLANNED' ? 'Planned start' : 'Started'} {formatDate(campaign.startDate)}
                {campaign.endDate ? ` · ${campaign.status === 'COMPLETED' ? 'Completed' : 'Planned end'} ${formatDate(campaign.endDate)}` : ''}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link className="btn-border" href="/manufacturing/campaigns">All campaigns</Link>
            {can('campaigns:update') && campaign ? <Link className="btn-primary" href={`/manufacturing/campaigns/${campaign._id}/edit`}>Edit campaign</Link> : null}
          </div>
        </div>}
      </header>

      {canViewOperations ? (
        <nav aria-label="Campaign views" className="flex flex-wrap gap-1 rounded-xl border border-white-100 bg-white-50 p-1">
          {CAMPAIGN_VIEWS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              aria-pressed={view === key}
              className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${view === key
                ? 'bg-primary text-white' : 'text-secondary-text hover:bg-white-100 hover:text-primary-text'}`}
              onClick={() => setActiveView(key)}
            >
              {label}
            </button>
          ))}
        </nav>
      ) : null}

      {id && canViewOperations ? (
        <div hidden={showShiftReport}>
          <CampaignOperations key={id} campaignId={id} canEdit={can('campaigns:update')} view={view} />
        </div>
      ) : null}

      <div hidden={!showShiftReport} className="space-y-5">
      <section id="shift-report" className="rounded-xl border border-color-100 bg-most-secondary/50 overflow-clip ">
        {loading && <Loading variant="skeleton" className="h-[234px] bg-secondary" />}
        {!loading &&<div className='p-5'>
          <div className="mb-4">
            <h2 className="text-lg font-semibold">Shift report filters</h2>
            <p className="mt-1 text-sm text-white-500">
              Day: selected date {DAY_SHIFT_START}–{NIGHT_SHIFT_START}. Night: selected date {NIGHT_SHIFT_START}–next date {DAY_SHIFT_START} (IST).
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <div>
              <label htmlFor="production-date" className="mb-1 block text-sm font-medium text-primary-text">Production date</label>
              <BaseDatePicker id="production-date" name="date" value={filters.date} onChange={value => updateFilter('date', value)} />
            </div>
            <AdaptiveSelectInput name="shift" label="Shift" value={filters.shift} options={SHIFT_OPTIONS} onChange={event => updateFilter('shift', event.target.value || 'DAY')} parent_className="mb-0" />
            <AdaptiveSelectInput name="quality" label="Quality" value={filters.quality} options={QUALITY_OPTIONS} onChange={event => updateFilter('quality', event.target.value || 'ALL')} parent_className="mb-0" />
            <AdaptiveSelectInput name="familyId" label="Product family" value={filters.familyId || 'ALL'} options={familyOptions} onChange={event => updateFilter('familyId', event.target.value || 'ALL')} parent_className="mb-0" />
          </div>
          {report?.range ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-action/30 bg-action/10 px-4 py-3 text-sm">
              <span className="font-medium">{report.range.shift === 'DAY' ? 'Day shift' : 'Night shift'} report</span>
              <span className="text-white-500">{formatDateTime(report.range.startIST)} → {formatDateTime(report.range.endIST)} · IST</span>
            </div>
          ) : null}
        </div> }
      </section>

      {error ? (
        <div className="rounded-xl border border-error/40 bg-error/10 p-4 text-sm text-error">
          <p className="font-semibold">Report could not be loaded</p>
          <p className="mt-1">{error}</p>
        </div>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" aria-label="Filtered production summary">
        <SummaryCard loading={loading} label="Total output" value={loading ? '…' : `${Number(summary.totalUnits || 0).toLocaleString('en-IN')} units`} detail={formatWeight(summary.totalWeightKg)} accent="text-action" />
        <SummaryCard loading={loading} label="Accepted" value={loading ? '…' : `${Number(summary.acceptedUnits || 0).toLocaleString('en-IN')} units`} detail={formatWeight(summary.acceptedWeightKg)} accent="text-emerald-400" />
        <SummaryCard loading={loading} label="Rejected" value={loading ? '…' : `${Number(summary.rejectedUnits || 0).toLocaleString('en-IN')} units`} detail={formatWeight(summary.rejectedWeightKg)} accent="text-red-400" />
        <SummaryCard loading={loading} label="Acceptance rate" value={loading ? '…' : `${Number(summary.acceptanceRate || 0).toFixed(2)}%`} detail={`Average ${formatWeight(summary.averageWeightKg)}`} />
        <SummaryCard loading={loading} label="Traceability" value={loading ? '…' : `${Number(summary.serializedUnits || 0).toLocaleString('en-IN')} serialized`} detail={`${Number(summary.unmappedUnits || 0).toLocaleString('en-IN')} unmapped records`} />
      </section>

      <section className="rounded-xl border border-color-100 bg-most-secondary overflow-clip">
        {loading && <Loading variant="skeleton" className="h-[225px] bg-secondary" />}
        {!loading &&<div>
          <div className="border-b border-white-100 px-5 py-4">
            <h2 className="text-lg font-semibold">Production summary</h2>
            <p className="mt-1 text-sm text-white-500">Grouped the same way as the daily production reports.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full">
              <thead className="bg-black-300 text-left text-xs uppercase tracking-wider text-white-500">
                <tr>
                  <th className="px-4 py-3">Item</th>
                  <th className="px-4 py-3">Specification</th>
                  <th className="px-4 py-3">Quality</th>
                  <th className="px-4 py-3 text-right">Units</th>
                  <th className="px-4 py-3 text-right">Weight</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white-100">
                {loading ? (
                  <tr><td colSpan="5" className="px-4 py-10 text-center text-sm text-white-500">Building shift summary…</td></tr>
                ) : report?.grouped?.length ? report.grouped.map(group => (
                  <tr key={productionRowKey(group)} className="hover:bg-white-100">
                    <td className="px-4 py-3"><ItemIdentity record={group} /></td>
                    <td className="px-4 py-3 text-sm text-white-700">{specificationText(group)}</td>
                    <td className="px-4 py-3"><QualityBadge accepted={group.statusOk} /></td>
                    <td className="px-4 py-3 text-right font-semibold">{Number(group.totalRolls || 0).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-right font-semibold">{formatWeight(group.totalWeight)}</td>
                  </tr>
                )) : (
                  <tr><td colSpan="5" className="px-4 py-10 text-center text-sm text-white-500">No production was recorded for this shift and filter selection.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>}
      </section>

      <section className="rounded-xl border border-color-100 bg-most-secondary">
        <div className="flex flex-col gap-3 border-b border-white-100 px-5 py-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-lg font-semibold">Individual production records</h2>
            <p className="mt-1 text-sm text-white-500">
              Load the exact PLC records for the selected date, shift, quality and product family only when you need them.
            </p>
          </div>
          {individualReport ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm text-white-500">
                {Number(individualPagination.total || 0).toLocaleString('en-IN')} records loaded
              </p>
              <button
                type="button"
                className="btn-border"
                disabled={individualLoading}
                onClick={loadIndividualRecords}
              >
                Refresh records
              </button>
            </div>
          ) : null}
        </div>
        {!individualRequested ? (
          <div className="flex flex-col items-start gap-4 px-5 py-8 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="font-medium">
                {Number(summary.totalUnits || 0).toLocaleString('en-IN')} individual records match the current report.
              </p>
              <p className="mt-1 text-sm text-white-500">
                The summary API stays fast because these detailed rows are fetched separately.
              </p>
            </div>
            <button
              type="button"
              className="btn-primary"
              disabled={loading || Number(summary.totalUnits || 0) === 0}
              onClick={loadIndividualRecords}
            >
              View all individual records
            </button>
          </div>
        ) : (
          <div className="p-3">
            {individualError ? (
              <div className="mb-3 flex flex-col gap-3 rounded-xl border border-error/40 bg-error/10 p-4 text-sm text-error sm:flex-row sm:items-center sm:justify-between">
                <span>{individualError}</span>
                <button type="button" className="btn-border" onClick={loadIndividualRecords}>
                  Try again
                </button>
              </div>
            ) : null}
            <Table
              columns={productionColumns}
              data={individualRecords}
              rowKey={productionRowKey}
              loading={individualLoading}
              pageSize={25}
              emptyMessage="No individual records match this selection."
            />
          </div>
        )}
      </section>
      </div>
    </div>
  );
}

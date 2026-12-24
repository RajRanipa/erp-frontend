'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import CustomInput from '@/Components/inputs/CustomInput';
import SelectInput from '@/Components/inputs/SelectInput';
import StatusNotice from '@/Components/StatusNotice';
import SalesReport, { downloadReport, views } from '@/Components/Sales/SalesReport';
import SalesPeriodClose from '@/Components/Sales/SalesPeriodClose';
import { kindLabels, useSalesAccess } from '@/Components/Sales/shared';
import { voucherToday } from '@/Components/Sales/voucherFormatting.mjs';
import { useUser } from '@/context/UserContext';
import useAuthz from '@/hooks/useAuthz';
import { formatDate } from '@/utils/date.mjs';
import { apiClient, getApiErrorMessage } from '@/lib/axiosInstance';
import { primary, secondary } from '../sales-orders/ui';

const read = async ([url]) => (await apiClient.get(url)).data;
const options = [{ value: 'ALL', label: 'All vouchers' }, ...Object.entries(kindLabels).map(([value,label]) => ({ value, label }))];
const hints = {
  register: 'Select a voucher to view or settle it. Select a customer to open their ledger.',
  ledger: 'Balances include prior postings. Dr is due from the customer and Cr is a customer credit.',
  pending: 'Open an invoice to link its completed sales order dispatch. Billing alone leaves warehouse stock unchanged.',
  outstanding: 'Balances include payments, credits and reversals through the selected date.',
  journal: 'Each row is one debit or credit in the sales book.',
  trial: 'Period movements from sales vouchers only. The difference between debits and credits should be zero.',
  gst: 'Sales and tax notes by HSN and SAC, net of reversals. Review separately before filing.',
};

function Register() {
  const { canPost } = useSalesAccess();
  const { can } = useAuthz();
  const { userId, companyId } = useUser();
  const [view, setView] = useState('register');
  const [customer, setCustomer] = useState(null);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('ALL');
  const [page, setPage] = useState(1);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState(voucherToday);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const ledger = view === 'ledger';
  const bills = view === 'outstanding';
  const params = new URLSearchParams({ view, page: String(page) });
  if (ledger) params.set('customerId', customer._id);
  else if (query) params.set('search', query);
  if (view === 'register' && kind !== 'ALL') params.set('kind', kind);
  if (from && !bills) params.set('from', from);
  if (to) params.set('to', to);
  const root = '/api/sales/reports?';
  const { data, error, isLoading, isValidating, mutate } = useSWR([root + params, companyId, userId], read,
    { shouldRetryOnError: false, dedupingInterval: 500 });
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);
  const pages = Math.max(1, Math.ceil((data?.total || 0) / 50));
  function select(next, row) {
    if (row) setCustomer({ _id: row.customerId, name: row.customer.name });
    setView(next);
    setPage(1);
    setKind('ALL');
    setSearch('');
    setQuery('');
    setExportError('');
  }
  async function exportRows() {
    setExporting(true);
    setExportError('');
    try {
      const rows = [];
      // A changing register must not silently produce a partial CSV.
      for (let i = 1; i <= pages; i++) {
        params.set('page', String(i));
        const batch = await read([root + params]);
        if (batch.total !== data.total || batch.revision !== data.revision) throw new Error('Sales entries changed. Refresh before exporting.');
        rows.push(...batch.rows);
      }
      if (rows.length !== data.total) throw new Error('Sales entries changed. Refresh before exporting.');
      downloadReport(view, rows, view + '-' + (to || voucherToday()));
    } catch (cause) { setExportError(getApiErrorMessage(cause)); }
    finally { setExporting(false); }
  }
  return <section className="mx-auto flex max-w-screen-2xl flex-col gap-4">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold">{ledger ? customer.name : 'Sales'}</h1>
        <p className="mt-1 text-sm text-primary-text">{ledger ? 'Customer ledger' : 'Vouchers and receivables'} · INR
          {data?.closedThrough && ' · Closed through ' + formatDate(data.closedThrough)}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {(can('salesorders:manage') || can('salesorders:submit')) && <Link className={secondary} href="/sales-orders">Sales orders</Link>}
        {canPost && <Link href="/sales/new" className={primary}>+ New invoice</Link>}
      </div>
    </header>
    <nav className="flex gap-1 overflow-x-auto border-b border-current/15" aria-label="Sales reports">
      {Object.entries({ ...views, ...(customer && { ledger: 'Customer ledger' }) }).map(([key,label]) =>
        <button key={key} aria-current={key === view ? 'page' : undefined} onClick={() => select(key)}
          className={'shrink-0 border-b-2 px-3 py-2 text-sm font-medium ' + (key === view ?
            'border-teal-600 bg-teal-600/10' : 'border-transparent hover:bg-current/5')}>{label}</button>)}
    </nav>
    <button className={secondary + ' justify-between sm:hidden'} aria-expanded={showFilters} aria-controls="report-filters"
      onClick={() => setShowFilters(!showFilters)}>
      {showFilters ? 'Hide filters' : 'Search and filter'}
      <span>{!bills && from && formatDate(from) + ' – '}{to ? formatDate(to) : 'All dates'}</span>
    </button>
    <div id="report-filters" className={(showFilters ? 'flex' : 'hidden') + ' flex-wrap items-end gap-3 sm:flex'}>
      {!ledger && <div className="min-w-44 flex-1">
        <CustomInput name="search" label="Search" placeholder="Voucher, customer or GSTIN" maxLength={100} value={search}
          parent_className="mb-0" onChange={e => { setPage(1); setSearch(e.target.value); }} />
      </div>}
      {view === 'register' && <div className="w-44 grow sm:grow-0">
        <SelectInput name="kind" label="Type" value={kind} options={options} parent_className="mb-0"
          onChange={e => { setKind(e.target.value || 'ALL'); setPage(1); }} />
      </div>}
      {!bills && <div className="w-40 grow sm:grow-0"><CustomInput type="date" name="from" label="From" value={from} max={to || undefined}
        parent_className="mb-0" onChange={e => { setPage(1); setFrom(e.target.value); }} /></div>}
      <div className="w-40 grow sm:grow-0"><CustomInput type="date" name="to" label={bills ? 'As of' : 'Through'} value={to}
        parent_className="mb-0" onChange={e => { setPage(1); setTo(e.target.value); }} /></div>
      <button className={secondary} onClick={() => { setFrom(''); setTo(voucherToday()); select(view); }}>Reset</button>
      <button className={secondary} disabled={isValidating} onClick={() => mutate()}>Refresh</button>
    </div>
    <p className="text-sm text-primary-text">{hints[view]}</p>
    {error && <StatusNotice severity="error">{getApiErrorMessage(error)}</StatusNotice>}
    {isLoading && <p role="status">Loading report…</p>}
    {!!data && !error && <>
      <SalesReport view={view} data={data} openLedger={row => select('ledger', row)} />
      <footer className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="flex items-center gap-2">
          <button className={secondary} onClick={exportRows} disabled={!data.total || exporting || query !== search.trim()}>
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
          <SalesPeriodClose closedThrough={data.closedThrough} onRefresh={mutate} />
        </div>
        <div className="flex items-center gap-2">
          <span>{data.total} {data.total === 1 ? 'row' : 'rows'} · {page} / {pages}</span>
          <button className={secondary} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <button className={secondary} disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      </footer>
      {exportError && <StatusNotice severity="error">{exportError}</StatusNotice>}
    </>}
  </section>;
}

export default function Sales() {
  const { canRead } = useSalesAccess();
  const { companyId, userId } = useUser();
  if (!canRead) return <StatusNotice>Sales accounting permission is required.</StatusNotice>;
  return <Register key={companyId + ':' + userId} />;
}

'use client';

import Link from 'next/link';
import AddButton from '@/Components/buttons/AddButton';
import SubmitButton from '@/Components/buttons/SubmitButton';
import Dialog from '@/Components/Dialog';
import CustomInput from '@/Components/inputs/CustomInput';
import ItemSelectInput, { ItemSpecifications } from '@/Components/inputs/ItemSelectInput';
import SelectInput from '@/Components/inputs/SelectInput';
import TextArea from '@/Components/inputs/TextArea';
import Table from '@/Components/layout/Table';
import Loading from '@/Components/Loading';
import { Toast } from '@/Components/toast';
import { getApiEnvelope, getApiErrorMessage } from '@/lib/axiosInstance';
import { formatDisplayName } from '@/utils/displayName.mjs';
import useAuthz from '@/hooks/useAuthz';
import { useCallback, useEffect, useRef, useState } from 'react';
import CampaignOutputReceipt from './CampaignOutputReceipt';
import { formatDateTime } from '../lib/formatters';
import { mixingDateTime, mixingMaterialName } from '../lib/mixing';
import {
  getCampaignOperations,
  reviewCampaignEntry,
  saveCampaignPlan,
  searchCampaignTargetItems,
} from '../lib/manufacturingApi';

const numberFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 6 });
const wholeUnits = new Set(['roll', 'rolls', 'bag', 'bags', 'nos', 'pieces', 'piece', 'pcs', 'pc', 'box']);
const PRIORITIES = [
  { value: '1', label: '1 · Make first' },
  { value: '2', label: '2 · Normal' },
  { value: '3', label: '3 · Can wait' },
];
const targetPriority = row => PRIORITIES.find(option => option.value === String(row?.priority)) || PRIORITIES[1];
const eventLabels = {
  MIX: 'Mixing batch',
  METER: 'Furnace meter',
  GRADE: 'Grade change',
  PAUSE: 'Line stopped',
  RESUME: 'Line resumed',
  OUTPUT: 'Manual output',
};
const outputLabels = {
  BLANKET: 'Blanket',
  BULK: 'Bulk fibre',
  ET: 'ET',
  NC: 'NC rejected rolls',
  SHORTS: 'Shot recovered',
  MODULE_STRIP: 'Module strips',
  BOARD: 'Board',
  MODULE: 'Module',
};
const meterLabels = {
  START: 'Opening',
  READING: 'During run',
  END: 'Closing',
};

function quantity(value, unit = '') {
  if (value === null || value === undefined || value === '' || !Number.isFinite(Number(value))) {
    return '—';
  }
  return [numberFormat.format(Number(value)), unit].filter(Boolean).join(' ');
}

function gradeLabel(value) {
  if (value == null || value === '') return '—';
  if (String(value).toUpperCase() === 'INTERMEDIATE') return 'Intermediate';
  return /^\d+(\.\d+)?$/.test(String(value)) ? `${value} °C` : value;
}

function itemText(row) {
  return formatDisplayName(row.name) || row.sku || '—';
}

function ItemName({ row }) {
  return (
    <div>
      <p className="font-medium">{itemText(row)}</p>
      <ItemSpecifications item={row} />
      {row.sku && row.sku !== itemText(row) ? <p className="text-xs text-secondary-text">{row.sku}</p> : null}
    </div>
  );
}

const planColumns = [
  { key: 'priority', header: 'Priority', render: row => <span className="whitespace-nowrap">{targetPriority(row).label}</span> },
  { key: 'name', header: 'Item', render: row => <ItemName row={row} /> },
  { key: 'quantity', header: 'Target', align: 'right', render: row => quantity(row.quantity, row.uom) },
  { key: 'produced', header: 'Made this run', align: 'right', render: row => quantity(row.produced, row.uom) },
  { key: 'remaining', header: 'Still to make', align: 'right', render: row => quantity(row.remaining, row.uom) },
  { key: 'onHand', header: 'On hand now', group: 'Stock & dispatch', groupCollapsed: true, align: 'right', render: row => quantity(row.onHand, row.uom) },
  { key: 'committed', header: 'Committed now', group: 'Stock & dispatch', groupCollapsed: true, align: 'right', render: row => quantity(row.committed, row.uom) },
  { key: 'dispatched', header: 'Dispatched during run', group: 'Stock & dispatch', groupCollapsed: true, align: 'right', render: row => quantity(row.dispatched, row.uom) },
];

const outputColumns = [
  { key: 'type', header: 'Output', render: row => outputLabels[row.type] || row.type || '—' },
  { key: 'grade', header: 'Production grade', render: row => gradeLabel(row.grade) },
  { key: 'name', header: 'Stock item', render: row => <ItemName row={row} /> },
  { key: 'quantity', header: 'Quantity', align: 'right', render: row => quantity(row.quantity, row.uom) },
  {
    key: 'weightKg',
    header: 'Weight',
    align: 'right',
    render: row => (
      <>
        <p>{quantity(row.weightKg, 'kg')}</p>
        {row.missingWeightRecords > 0 ? (
          <p className="text-xs text-secondary-text">{quantity(row.missingWeightRecords)} records lack weight</p>
        ) : null}
      </>
    ),
  },
];

const materialColumns = [
  { key: 'name', header: 'Material', render: row => <ItemName row={row} /> },
  { key: 'grade', header: 'Mix grade', render: row => gradeLabel(row.grade) },
  { key: 'weightKg', header: 'Used', align: 'right', render: row => quantity(row.weightKg, 'kg') },
];

const withheldColumns = [
  { key: 'at', header: 'Date and time (IST)', render: row => formatDateTime(row.at) },
  { key: 'reference', header: 'Reference' },
  {
    key: 'type',
    header: 'Output',
    render: row => [outputLabels[row.type] || row.type, gradeLabel(row.grade)].filter(Boolean).join(' · '),
  },
  { key: 'weightKg', header: 'Weight', align: 'right', render: row => quantity(row.weightKg, 'kg') },
  {
    key: 'reason',
    header: 'Reason',
    render: row => row.reason === 'MATCHED_GATEWAY' ? 'Already counted by the gateway' : 'Possible duplicate. Review required.',
  },
];

function entryDetails(row) {
  switch (row.type) {
    case 'MIX':
      return [
        row.batchNo ? `Batch ${row.batchNo}` : '',
        row.grade ? gradeLabel(row.grade) : '',
        row.approvedShortsKg != null ? `Shot set by manager: ${quantity(row.approvedShortsKg, 'kg')}` : '',
        row.materials?.length ? row.materials.map(material =>
          `${mixingMaterialName(material)} · ${quantity(material.weightKg, 'kg')}`).join(', ') : '',
      ].filter(Boolean).join(' · ');
    case 'METER':
      return [meterLabels[row.meterRole], quantity(row.kwh, 'kWh')].filter(Boolean).join(' · ');
    case 'GRADE':
      return gradeLabel(row.grade);
    case 'PAUSE':
    case 'RESUME':
      return row.reason || '';
    case 'OUTPUT':
      return [
        outputLabels[row.outputType] || row.outputType,
        row.grade ? gradeLabel(row.grade) : '',
        row.name ? itemText(row) : '',
        row.outputType !== 'ET' && row.quantity != null ? quantity(row.quantity, row.uom) : '',
        row.weightKg != null ? quantity(row.weightKg, 'kg') : '',
        row.reference,
      ].filter(Boolean).join(' · ');
    default:
      return '';
  }
}

const buildEntryColumns = canReadStock => [
  { key: 'at', header: 'Date and time (IST)', render: row => row.type === 'MIX' ? mixingDateTime(row) : formatDateTime(row.at) },
  { key: 'type', header: 'Entry', render: row => eventLabels[row.type] || row.type || '—' },
  {
    key: 'details',
    header: 'Details',
    render: row => (
      <div className="max-w-2xl break-words">
        <p>{entryDetails(row) || '—'}</p>
        {[
          [row.inventoryTransactionId, row.inventoryTransactionNo, 'Stock issue'],
          [row.inventoryReversalTransactionId, row.inventoryReversalTransactionNo, 'Stock reversal'],
          [row.outputInventoryTransactionId, row.outputInventoryTransactionNo, 'Stock receipt'],
        ].filter(([id]) => id).map(([id, number, label]) => canReadStock ? (
          <Link key={id} className="mr-3 text-xs text-action hover:underline" href={`/inventory/movements?transactionId=${id}`}>
            {[label, number].filter(Boolean).join(' · ')}
          </Link>
        ) : <span key={id} className="mr-3 text-xs text-secondary-text">{label} posted</span>)}
        {row.note && row.note !== row.reason ? <p className="text-xs text-secondary-text">{row.note}</p> : null}
        {row.active === false ? (
          <p className="mt-1 text-xs text-error">
            Voided {formatDateTime(row.voidedAt)}{row.voidReason ? ` · ${row.voidReason}` : ''}
          </p>
        ) : null}
        {row.reconciledAt ? (
          <p className="mt-1 text-xs text-secondary-text">
            Confirmed as separate output {formatDateTime(row.reconciledAt)}
            {row.reconcileReason ? ` · ${row.reconcileReason}` : ''}
          </p>
        ) : null}
      </div>
    ),
  },
];

function targetDraft(row, key) {
  return {
    key,
    item: row ? { ...row, _id: row.itemId, baseUom: row.baseUom || row.uom } : null,
    quantity: row?.quantity != null ? String(row.quantity) : '',
    priority: targetPriority(row).value,
  };
}

function completeTarget(row) {
  const amount = Number(row.quantity);
  if (!row.item?._id || !Number.isFinite(amount)) return false;
  return wholeUnits.has(row.item.baseUom)
    ? Number.isSafeInteger(amount) && amount >= 1
    : amount >= 0.000001;
}

function PlanEditor({ campaignId, plan, onCancel, onReload, onSave }) {
  const nextKey = useRef(Math.max(plan.targets.length, 1));
  const [targets, setTargets] = useState(() => plan.revision === 0 && !plan.targets.length
    ? [targetDraft(null, 0)]
    : plan.targets.map((row, index) => targetDraft(row, index)));
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const completeTargets = targets.every(completeTarget);
  const searchItems = useCallback((params, signal) => (
    searchCampaignTargetItems(campaignId, params.search, signal)
  ), [campaignId]);

  function updateTarget(key, fields) {
    setTargets(current => current.map(row => row.key === key ? { ...row, ...fields } : row));
  }

  function addTarget() {
    if (!completeTargets || targets.length >= 200) return;
    const key = nextKey.current++;
    setTargets(current => current.length < 200 && current.every(completeTarget)
      ? [...current, targetDraft(null, key)] : current);
  }

  async function submit(event) {
    event.preventDefault();
    if (saving || stale) return;
    setError('');
    if (plan.revision === 0 && !targets.length) {
      setError('Add at least one target to the first plan.');
      return;
    }
    const invalid = targets.findIndex(row => !completeTarget(row));
    if (invalid >= 0) {
      setError(`Select an item and enter a valid target for row ${invalid + 1}.`);
      return;
    }
    const rows = targets.map(row => ({
      itemId: row.item._id,
      quantity: Number(row.quantity),
      priority: Number(row.priority),
    }));
    if (new Set(rows.map(row => row.itemId)).size !== rows.length) {
      setError('Add each item to the plan once.');
      return;
    }
    if (plan.revision > 0 && !note.trim()) {
      setError('Enter a reason for this plan revision.');
      return;
    }
    setSaving(true);
    try {
      const result = await saveCampaignPlan(campaignId, {
        revision: plan.revision,
        targets: rows,
        note: note.trim(),
      });
      onSave(result);
      Toast.success('Production plan saved');
    } catch (err) {
      if (getApiEnvelope(err)?.error?.code === 'CAMPAIGN_PLAN_STALE') setStale(true);
      setError(getApiErrorMessage(err, 'Unable to save the production plan.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="rounded-lg border border-color-100 bg-secondary p-4">
      <fieldset disabled={saving} className="space-y-4">
        <legend className="px-1 font-semibold">Edit production targets</legend>
        <p className="text-sm text-secondary-text">Use 1 for urgent items, 2 for normal work, and 3 for stock that can wait.</p>
        {targets.map((row, index) => (
          <div key={row.key} className="grid grid-cols-2 items-start gap-3 border-b border-color-100 pb-3 lg:grid-cols-[minmax(0,1fr)_8rem_9.5rem_auto]">
            <div className="col-span-2 min-w-0 lg:col-span-1">
              <ItemSelectInput
                name={`campaign-target-item-${row.key}`}
                label="Item"
                value={row.item?._id || ''}
                selectedItem={row.item}
                excludedItemIds={targets.filter(other => other.key !== row.key).map(other => other.item?._id).filter(Boolean)}
                onItemChange={item => updateTarget(row.key, {
                  item,
                  quantity: item?._id === row.item?._id ? row.quantity : '',
                })}
                searchItems={searchItems}
                parent_className="mb-0"
                className="min-w-0 pr-9"
                dropdownHeight="max-h-56"
                inlineDropdown
                required
              />
            </div>
            <CustomInput
              name={`campaign-target-quantity-${row.key}`}
              label={row.item?.baseUom ? `Target (${row.item.baseUom})` : 'Target quantity'}
              value={row.quantity}
              onChange={event => updateTarget(row.key, { quantity: event.target.value })}
              type="number"
              min={wholeUnits.has(row.item?.baseUom) ? 1 : 0.000001}
              step={wholeUnits.has(row.item?.baseUom) ? 1 : 'any'}
              parent_className="mb-0"
              inlineError
              required
            />
            <SelectInput
              name={`campaign-target-priority-${row.key}`}
              label="Priority"
              value={row.priority}
              options={PRIORITIES}
              onChange={event => updateTarget(row.key, { priority: event.target.value })}
              parent_className="mb-0"
            />
            <button
              type="button"
              className="btn-border col-span-2 justify-self-end lg:col-span-1 lg:mt-6"
              aria-label={`Remove target ${index + 1}`}
              onClick={() => setTargets(current => current.filter(other => other.key !== row.key))}
            >
              Remove
            </button>
          </div>
        ))}
        {targets.length < 200 ? (
          <div className="flex flex-wrap items-center gap-2">
            <AddButton title="Add target" disabled={!completeTargets} onClick={addTarget} />
            {!completeTargets ? (
              <span className="text-xs text-secondary-text">Select an item and enter its target quantity before adding another.</span>
            ) : null}
          </div>
        ) : null}
        {plan.revision > 0 ? <TextArea
          name="campaign-plan-note"
          label="Reason for the change"
          rows={2}
          maxLength={500}
          required={plan.revision > 0}
          value={note}
          onChange={event => setNote(event.target.value)}
          parentClass="mb-0"
        /> : null}
        {error ? <p role="alert" className="text-sm text-error">{error}</p> : null}
        <div className="flex flex-wrap gap-2">
          <SubmitButton loading={saving} disabled={stale} label="Save plan" />
          {stale ? <button type="button" className="btn-border" onClick={onReload}>Reload latest plan</button> : null}
          <button type="button" className="btn-border" onClick={onCancel}>Cancel editing</button>
        </div>
      </fieldset>
    </form>
  );
}

function PlanHistory({ history }) {
  if (!history.length) return null;
  return (
    <details className="rounded-lg border border-color-100 px-4 py-3">
      <summary className="cursor-pointer font-medium">Plan history</summary>
      <ol className="mt-3 space-y-3">
        {[...history].sort((a, b) => b.revision - a.revision).map(row => (
          <li key={row.revision} className="rounded-md bg-secondary px-3 py-2 text-sm">
            <p className="font-medium">Revision {row.revision} · {formatDateTime(row.at)}</p>
            {row.note ? <p className="text-secondary-text">{row.note}</p> : null}
            {row.targets?.length ? (
              <ul className="mt-1 text-secondary-text">
                {row.targets.map(target => (
                  <li key={target.itemId} className="py-1">
                    {itemText(target)} · {quantity(target.quantity, target.uom)} · {targetPriority(target).label}
                    <ItemSpecifications item={target} />
                  </li>
                ))}
              </ul>
            ) : <p className="text-secondary-text">No targets</p>}
          </li>
        ))}
      </ol>
    </details>
  );
}

function OperationCard({ title, value, detail }) {
  return (
    <div className="rounded-lg border border-color-100 bg-secondary p-4">
      <dt className="text-sm text-secondary-text">{title}</dt>
      <dd className="mt-1">
        <p className="text-xl font-semibold">{value}</p>
        {detail ? <p className="mt-1 text-xs text-secondary-text">{detail}</p> : null}
      </dd>
    </div>
  );
}

function EntryReview({ action, campaignId, entry, getBackFocus, onCancel, onSave }) {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const including = action === 'include';

  function cancel() {
    if (submitting) return;
    setReason('');
    setError('');
    onCancel();
  }

  async function submit(event) {
    event.preventDefault();
    if (submitting || !entry) return;
    const explanation = reason.trim();
    if (!explanation) {
      setError('Enter a reason for this decision.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const result = await reviewCampaignEntry(campaignId, entry._id || entry.entryId, action, explanation);
      setReason('');
      onSave(result);
      Toast.success(including ? 'Confirmed as separate output' : 'Operator entry voided');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to save this decision.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={Boolean(entry)}
      title={including ? 'Include as separate output' : 'Void operator entry'}
      size="sm"
      side="center"
      closeOnOverlay={!submitting}
      closeOnEsc={!submitting}
      onClose={submitting ? undefined : cancel}
      getBackFocus={getBackFocus}
    >
      {entry ? <form onSubmit={submit} className="space-y-4">
        <p className="text-sm">
          {outputLabels[entry.type] || eventLabels[entry.type] || entry.type} · {entry.type === 'MIX' ? mixingDateTime(entry) : formatDateTime(entry.at)}
        </p>
        <p className="text-sm">
          {including
            ? 'Confirm that this weight and quantity were produced separately from the gateway records.'
            : 'The entry will stay in the campaign history. Its values will be excluded from the run totals.'}
        </p>
        <TextArea
          name="campaign-entry-void-reason"
          label="Reason"
          value={reason}
          onChange={event => setReason(event.target.value)}
          maxLength={500}
          parentClass="mb-0"
          disabled={submitting}
          required
        />
        {error ? <p role="alert" className="text-sm text-error">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-border" disabled={submitting} onClick={cancel}>Cancel</button>
          <SubmitButton loading={submitting} label={including ? 'Include output' : 'Void entry'} />
        </div>
      </form> : null}
    </Dialog>
  );
}

export default function CampaignOperations({ campaignId, canEdit, view = 'production-plan' }) {
  const { can } = useAuthz();
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [review, setReview] = useState(null);
  const [receiving, setReceiving] = useState(false);
  const requestRef = useRef(null);
  const reviewTrigger = useRef(null);
  const refreshButton = useRef(null);

  const refresh = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true);
    setError('');
    try {
      const data = await getCampaignOperations(campaignId, controller.signal);
      if (!controller.signal.aborted) setResult(data);
    } catch (err) {
      if (!controller.signal.aborted) setError(getApiErrorMessage(err, 'Unable to load campaign operations.'));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [campaignId]);

  useEffect(() => {
    refresh();
    return () => requestRef.current?.abort();
  }, [refresh]);

  const plan = result?.plan;
  const summary = result?.summary;
  const electricity = summary?.electricity;
  const downtime = summary?.downtime;
  const coverage = summary?.coverage;
  const dispatch = summary?.dispatchActivity;
  const withheld = summary?.withheldManualOutputs || [];
  const mayEditPlan = canEdit && result?.campaign?.status !== 'COMPLETED';
  const mayReview = canEdit && ['RUNNING', 'COMPLETED'].includes(result?.campaign?.status);
  const mayReceiveOutput = can('production:create') && result?.campaign?.status === 'RUNNING';
  const outputWarehouses = result?.options?.outputWarehouses || [];

  function beginReview(action, entry, event) {
    reviewTrigger.current = event.currentTarget;
    setReview({ action, entry });
  }

  const getReviewFocus = useCallback(() => (
    reviewTrigger.current?.isConnected ? reviewTrigger.current : refreshButton.current
  ), []);

  const entryColumns = buildEntryColumns(can('inventory:read'));
  const columns = mayReview ? [
    ...entryColumns,
    {
      key: 'actions',
      header: 'Action',
      render: row => row.active !== false && !row.outputInventoryTransactionId && !row.feed ? (
        <button
          type="button"
          className="btn-border whitespace-nowrap"
          disabled={loading || editing}
          aria-label={`Void ${eventLabels[row.type] || row.type} entry`}
          onClick={event => beginReview('void', row, event)}
        >
          Void
        </button>
      ) : null,
    },
  ] : entryColumns;
  const reviewColumns = mayReview ? [
    ...withheldColumns,
    {
      key: 'actions',
      header: 'Action',
      render: row => row.reason === 'POSSIBLE_DUPLICATE' ? (
        <button
          type="button"
          className="btn-border whitespace-nowrap"
          disabled={loading || editing}
          onClick={event => beginReview('include', row, event)}
        >
          Include as separate
        </button>
      ) : null,
    },
  ] : withheldColumns;

  return (
    <section id="campaign-operations" className="space-y-4 rounded-xl border border-color-100 bg-most-secondary p-4 sm:p-5">
      {loading && !result ? <Loading variant="skeleton" className="h-40" /> : null}
      {error ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-error/40 bg-error/10 p-3 text-sm">
          <p role="alert" className="text-error">{error}</p>
          <button type="button" className="btn-border" disabled={loading || editing || Boolean(review)} onClick={refresh}>Try again</button>
        </div>
      ) : null}
      {plan && summary ? (
        <>
          <section id="production-plan" hidden={view !== 'production-plan'} className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Production plan</h2>
                {plan.revision > 0 ? <p className="text-sm text-secondary-text">Revision {plan.revision}</p> : null}
              </div>
              {mayEditPlan && !editing ? (
                <button type="button" className="btn-primary" disabled={loading} onClick={() => setEditing(true)}>
                  {plan.revision > 0 ? 'Edit plan' : 'Add production targets'}
                </button>
              ) : null}
            </div>
            {editing ? (
              <PlanEditor
                campaignId={campaignId}
                plan={plan}
                onCancel={() => setEditing(false)}
                onReload={() => { setEditing(false); refresh(); }}
                onSave={data => { setResult(data); setEditing(false); }}
              />
            ) : (
              <>
                <Table columns={planColumns} data={summary.targets || []} rowKey={row => row.itemId} emptyMessage="No production targets have been set." />
                {summary.targets?.length ? (
                  <details className="rounded-lg border border-color-100 px-4 py-3 text-sm">
                    <summary className="cursor-pointer font-medium">How plan totals are counted</summary>
                    <p className="mt-2 text-secondary-text">On hand and committed show current company totals. Dispatch includes stock made earlier and shipped during this run.</p>
                    {dispatch?.start && dispatch?.end ? (
                      <p className="mt-1 text-secondary-text">Dispatch window {formatDateTime(dispatch.start)} to {formatDateTime(dispatch.end)} (IST).</p>
                    ) : null}
                    {summary.targets.some(row => ['BOARD', 'MODULE'].includes(row.type)) ? (
                      <p className="mt-1 text-secondary-text">Board output is tracked in Production Orders. Module totals here count accepted gateway output linked to an item.</p>
                    ) : null}
                  </details>
                ) : null}
                <PlanHistory history={plan.history || []} />
              </>
            )}
          </section>

          <section id="run-summary" hidden={view !== 'run-summary'} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Run summary</h2>
              <div className="flex flex-wrap gap-2">
                {mayReceiveOutput && <button type="button" className="btn-primary" disabled={loading || !outputWarehouses.length || Boolean(review)}
                  onClick={() => setReceiving(true)}>Receive manual production</button>}
                <button ref={refreshButton} type="button" className="btn-border" disabled={loading || editing || Boolean(review)} onClick={refresh}>
                  Refresh
                </button>
              </div>
            </div>
            {mayReceiveOutput && !outputWarehouses.length && <p className="text-sm text-secondary-text">Add an active warehouse to receive manual output.</p>}
            <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <OperationCard
                title="Total fibre produced"
                value={quantity(summary.totalFibreKg, 'kg')}
                detail="Blanket, Bulk, ET, NC rolls and inline module strips."
              />
              <OperationCard
                title="Furnace electricity"
                value={quantity(electricity?.usedKwh, 'kWh')}
                detail={electricity?.readingDecreased
                  ? 'Review the meter readings before using this total.'
                  : `Opening ${quantity(electricity?.startKwh, 'kWh')} · ${electricity?.endKwh != null ? `Closing ${quantity(electricity.endKwh, 'kWh')}` : `Latest ${quantity(electricity?.latestKwh, 'kWh')}`}`}
              />
              <OperationCard
                title="Line stoppages"
                value={quantity(downtime?.minutes, 'min')}
                detail={downtime?.open ? `Line stopped since ${formatDateTime(downtime.openSince)}.` : ''}
              />
              <OperationCard
                title="Materials in recorded mixes"
                value={quantity(summary.totalMaterialsKg, 'kg')}
                detail={[
                  `Shot used ${quantity(summary.actualShortsKg, 'kg')}`,
                  summary.approvedShortsKg > 0 ? `Manager’s Shot quantity ${quantity(summary.approvedShortsKg, 'kg')}` : '',
                ].filter(Boolean).join(' · ')}
              />
            </dl>
            <h4 className="font-medium">Production output</h4>
            {coverage ? (
              <p className="text-sm text-secondary-text">
                {[
                  `${quantity(coverage.gatewayRecords)} gateway records`,
                  `${quantity(coverage.manualIncluded)} manual records included`,
                  coverage.unmappedGatewayRecords > 0 ? `${quantity(coverage.unmappedGatewayRecords)} gateway records need an item mapping` : '',
                  coverage.ignoredGatewayRecords > 0 ? `${quantity(coverage.ignoredGatewayRecords)} gateway records outside this summary` : '',
                  coverage.gradeMismatches > 0 ? `${quantity(coverage.gradeMismatches)} gateway records disagree with the logged grade` : '',
                  coverage.manualNeedsReview > 0 ? `${quantity(coverage.manualNeedsReview)} manual records need review` : '',
                  coverage.manualReconciled > 0 ? `${quantity(coverage.manualReconciled)} manual records confirmed as separate output` : '',
                ].filter(Boolean).join(' · ')}
              </p>
            ) : null}
            <Table
              columns={outputColumns}
              data={summary.outputs || []}
              rowKey={row => `${row.type}:${row.grade}:${row.itemId || row.name}:${row.uom}`}
              emptyMessage="No output has been recorded for this run."
            />
            {withheld.length ? (
              <details className="rounded-lg border border-color-100 p-3" open={coverage?.manualNeedsReview > 0 || undefined}>
                <summary className="cursor-pointer font-medium">Excluded manual output ({withheld.length})</summary>
                <p className="my-2 text-sm text-secondary-text">These entries stay visible for comparison with the gateway. The production totals exclude their quantities and weights.</p>
                <Table columns={reviewColumns} data={withheld} rowKey={row => row.entryId} />
              </details>
            ) : null}
            <details className="rounded-lg border border-color-100 p-3">
              <summary className="cursor-pointer font-medium">Mixing materials</summary>
              <div className="mt-3"><Table columns={materialColumns} data={summary.materials || []} rowKey={row => `${row.grade}:${row.itemId || row.name}`} emptyMessage="No mixing materials have been recorded." /></div>
            </details>
            <details className="rounded-lg border border-color-100 p-3">
              <summary className="cursor-pointer font-medium">Operator entries ({result.entries?.length || 0})</summary>
              <div className="mt-3"><Table columns={columns} data={result.entries || []} rowKey={row => row._id} emptyMessage="No operator entries have been recorded." /></div>
            </details>
          </section>
        </>
      ) : null}
      <EntryReview
        campaignId={campaignId}
        action={review?.action}
        entry={review?.entry}
        getBackFocus={getReviewFocus}
        onCancel={() => setReview(null)}
        onSave={data => { setResult(data); setReview(null); }}
      />
      {receiving && <CampaignOutputReceipt campaignId={campaignId} warehouses={outputWarehouses}
        stripPackagingItems={result?.options?.stripPackagingItems}
        onClose={() => setReceiving(false)} onSaved={data => {
          setResult(data);
          setReceiving(false);
          Toast.success('Production output recorded');
        }} />}
    </section>
  );
}

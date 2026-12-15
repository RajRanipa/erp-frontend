'use client';

import { useEffect, useRef, useState } from 'react';
import Dialog from '@/Components/Dialog';
import Loading from '@/Components/Loading';
import SubmitButton from '@/Components/buttons/SubmitButton';
import CheckBox from '@/Components/inputs/CheckBox';
import CustomInput from '@/Components/inputs/CustomInput';
import { getApiErrorMessage } from '@/lib/axiosInstance';
import BatchComposition from './BatchComposition';
import { todayInIndia } from '../lib/formatters';
import { getPendingMixingBatches, recordFurnaceFeed } from '../lib/manufacturingApi';
import { mixingDateTime, mixingGradeLabel, mixingWeight, operationDateError, operationRequestKey } from '../lib/mixing';

const PAGE_SIZE = 12;
const BATCH_LIMIT = 100;

export default function FurnaceFeedForm({ open, onClose, onSaved }) {
  const request = useRef(null);
  const [date, setDate] = useState(todayInIndia);
  const [time, setTime] = useState('');
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [pending, setPending] = useState(null);
  const [selected, setSelected] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !date) return undefined;
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    getPendingMixingBatches({ date, page, limit: PAGE_SIZE }, controller.signal)
      .then(result => { if (!controller.signal.aborted) setPending(result); })
      .catch(err => {
        if (!controller.signal.aborted) setLoadError(getApiErrorMessage(err, 'Unable to load batches.'));
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [open, date, page, reload]);

  const selectedBatches = Object.values(selected);
  const selectedCount = selectedBatches.length;
  const selectedKg = selectedBatches.reduce((sum, batch) => sum + (Number(batch.totalKg) || 0), 0);
  const batches = pending?.batches || [];
  const currentPage = pending?.pagination?.page || page;
  const pages = Math.max(1, pending?.pagination?.pages || 1);

  function toggleBatch(batch, checked) {
    setSaveError('');
    setSelected(current => {
      if (checked) {
        if (Object.hasOwn(current, batch._id) || Object.keys(current).length >= BATCH_LIMIT) return current;
        return { ...current, [batch._id]: batch };
      }
      if (!Object.hasOwn(current, batch._id)) return current;
      const next = { ...current };
      delete next[batch._id];
      return next;
    });
  }

  async function save(event) {
    event.preventDefault();
    if (saving || !selectedCount) return;
    setSaveError('');
    const dateError = operationDateError(date, time);
    if (dateError) {
      setSaveError(dateError);
      return;
    }
    const laterMix = time && selectedBatches.find(batch => batch.date === date && batch.time && batch.time > time);
    if (laterMix) {
      setSaveError(`Batch ${laterMix.batchNo} was mixed after the feed time you entered.`);
      return;
    }
    const payload = { batchIds: Object.keys(selected).sort(), date, ...(time ? { time } : {}) };
    const fingerprint = JSON.stringify(payload);
    if (request.current?.fingerprint !== fingerprint) {
      request.current = { fingerprint, key: operationRequestKey('furnace-feed') };
    }
    setSaving(true);
    try {
      const result = await recordFurnaceFeed(payload, request.current.key);
      onSaved(result);
    } catch (err) {
      setSaveError(getApiErrorMessage(err, 'Unable to record furnace feed.'));
      if (err?.response?.status === 409) setReload(value => value + 1);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} closeOnEsc={!saving} closeOnOverlay={!saving}
      title="Record furnace feed" side="center" size="lg" dialogHight="max-h-[72vh]"
      actions={(
        <>
          <button type="button" className="btn-border" disabled={saving} onClick={onClose}>Cancel</button>
          <SubmitButton form="record-furnace-feed-form" loading={saving} disabled={!date || !selectedCount}
            label={selectedCount ? `Save feed (${selectedCount})` : 'Save feed'} />
        </>
      )}>
      <form id="record-furnace-feed-form" onSubmit={save} className="space-y-4">
        <fieldset disabled={saving} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <CustomInput label="Feed date (IST)" name="furnaceFeedDate" type="date" value={date} max={todayInIndia()}
              onChange={event => {
                if (event.target.value === date) return;
                setLoading(true);
                setDate(event.target.value);
                setPage(1);
                setSelected({});
                setSaveError('');
              }}
              parent_className="mb-0" inlineError required autoFocus />
            <CustomInput label="Feed time (optional, IST)" name="furnaceFeedTime" type="time" value={time}
              onChange={event => {
                setTime(event.target.value);
                setSaveError('');
              }}
              parent_className="mb-0" inlineError />
          </div>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-medium">Batches without a recorded feed</h3>
              {selectedCount ? (
                <button type="button" className="btn-border" onClick={() => {
                  setSelected({});
                  setSaveError('');
                }}>Clear selection</button>
              ) : null}
            </div>
            {selectedCount ? (
              <p aria-live="polite" className="text-sm text-secondary-text">
                {selectedCount} selected · {mixingWeight(selectedKg)}
              </p>
            ) : null}
            {selectedCount >= BATCH_LIMIT ? (
              <p className="text-sm text-secondary-text">Save these {BATCH_LIMIT} batches before selecting more.</p>
            ) : null}
            {!date ? (
              <p className="text-sm text-secondary-text">Choose the feed date to see available batches.</p>
            ) : loading ? (
              <div role="status" aria-label="Loading batches"><Loading variant="skeleton" className="h-20" /></div>
            ) : loadError ? (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <p className="text-error">{loadError}</p>
                <button type="button" className="btn-border" onClick={() => setReload(value => value + 1)}>Retry</button>
              </div>
            ) : (
              <>
                {!batches.length ? <p className="text-sm text-secondary-text">No available batches for this feed date.</p> : null}
                <div className="grid gap-2 sm:grid-cols-2">
                  {batches.map(batch => (
                    <article key={batch._id} className="rounded-lg border border-color-100 p-2 text-sm">
                      <CheckBox name={`furnace-batch-${batch._id}`} label={batch.batchNo} labelPlacement="inline"
                        checked={Object.hasOwn(selected, batch._id)}
                        disabled={selectedCount >= BATCH_LIMIT && !Object.hasOwn(selected, batch._id)}
                        onChange={event => toggleBatch(batch, event.target.checked)} parent_className="mb-1" />
                      <div className="space-y-1 px-2 pb-1">
                        <p className="text-xs text-secondary-text">
                          {[mixingGradeLabel(batch.grade), `Mixed ${mixingDateTime(batch)}`, batch.campaign?.name].filter(Boolean).join(' · ')}
                        </p>
                        <BatchComposition materials={batch.materials} />
                        {batch.note ? <p className="line-clamp-2 break-words text-xs text-secondary-text" title={batch.note}>{batch.note}</p> : null}
                      </div>
                    </article>
                  ))}
                </div>
                {pages > 1 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span aria-live="polite">Page {currentPage} of {pages}</span>
                    <div className="flex gap-2">
                      <button type="button" className="btn-border" disabled={currentPage <= 1}
                        onClick={() => setPage(currentPage - 1)}>Previous</button>
                      <button type="button" className="btn-border" disabled={currentPage >= pages}
                        onClick={() => setPage(currentPage + 1)}>Next</button>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </fieldset>
        {saveError ? <p role="alert" className="text-sm text-error">{saveError}</p> : null}
      </form>
    </Dialog>
  );
}

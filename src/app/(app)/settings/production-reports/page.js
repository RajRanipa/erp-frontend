'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import SubmitButton from '@/Components/buttons/SubmitButton';
import CheckBox from '@/Components/inputs/CheckBox';
import CustomInput from '@/Components/inputs/CustomInput';
import FormHolder from '@/Components/inputs/FormHolder';
import { Spinner } from '@/Components/Loading';
import { axiosInstance } from '@/lib/axiosInstance';
import { formatDisplayName } from '@/utils/displayName.mjs';

const endpoint = '/api/production/report-recipients';

export default function ProductionReportSettings() {
  const [recipients, setRecipients] = useState([]);
  const [selected, setSelected] = useState([]);
  const [saved, setSaved] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async (signal) => {
    setLoading(true);
    setError('');
    try {
      const { data } = await axiosInstance.get(endpoint, { signal });
      const ids = data.recipientIds || [];
      setRecipients(data.recipients || []);
      setSelected(ids);
      setSaved(ids);
      setReady(true);
    } catch (failure) {
      if (!signal?.aborted) setError(failure.response?.data?.message || 'Could not load recipients.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    return recipients.filter(person => `${person.name} ${person.email}`.toLowerCase().includes(query));
  }, [recipients, search]);
  const changed = selected.length !== saved.length || selected.some(id => !saved.includes(id));

  async function save(event) {
    event.preventDefault();
    if (!ready || !changed || saving || selected.length > 100) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const { data } = await axiosInstance.put(endpoint, { recipientIds: selected });
      setSelected(data.recipientIds);
      setSaved(data.recipientIds);
      setMessage(data.recipientIds.length ? 'Production report recipients saved.' : 'Production report delivery is now paused.');
    } catch (failure) {
      setError(failure.response?.data?.message || 'Could not save recipients.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex max-w-3xl flex-col gap-4 p-4">
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold text-primary-text">Production Reports</h1>
        <p className="text-sm text-secondary-text">Choose who receives shift reports when there is production to report.</p>
        <p className="text-sm text-secondary-text">Night shift: 8:00 AM IST · Day shift: 8:00 PM IST</p>
      </header>
      <FormHolder title="Report recipients">
        <form className="flex flex-col gap-4" onSubmit={save}>
          <p className="text-sm text-secondary-text">
            Recipients need production access. They can turn on Mobile notifications in Orient Factory → Settings → Notifications.
            Email follows each account’s preference. No recipients selected means no reports are sent.
          </p>
          {error && <p className="text-sm text-error" role="alert">{error}</p>}
          {message && <p className="text-sm text-primary-text" role="status">{message}</p>}
          {loading ? <Spinner size="sm" label="Loading recipients…" /> : !ready
            ? <SubmitButton type="button" label="Try again" className="self-start" onClick={() => load()} />
            : <>
              <CustomInput
                label="Find a member"
                name="report-recipient-search"
                type="search"
                value={search}
                placeholder="Search by name or email"
                onChange={event => setSearch(event.target.value)}
                parent_className="mb-0"
              />
              <fieldset className="flex min-w-0 flex-col gap-2" disabled={saving}>
                <legend className="mb-2 text-sm font-medium text-primary-text">Eligible company members</legend>
                {!shown.length && <p className="text-sm text-secondary-text">{search.trim() ? 'No matching members.' : 'No active members with production access.'}</p>}
                {shown.map(person => (
                  <CheckBox
                    key={person.id}
                    name={`report-recipient-${person.id}`}
                    label={formatDisplayName(person.name) || person.email}
                    labelPlacement="inline"
                    info={`${person.email}${person.emailEnabled ? '' : ' · Email disabled'}`}
                    checked={selected.includes(person.id)}
                    disabled={saving}
                    parent_className="mb-0"
                    onChange={event => {
                      const checked = event.target.checked;
                      setMessage('');
                      setSelected(ids => checked ? [...ids, person.id] : ids.filter(id => id !== person.id));
                    }}
                  />
                ))}
              </fieldset>
              <div className="flex flex-wrap items-center gap-3 border-t border-white-100 pt-3">
                <SubmitButton label="Save recipients" loading={saving} disabled={!changed || selected.length > 100} />
                <span className="text-sm text-secondary-text" role="status">{selected.length > 100 ? 'Choose up to 100 recipients.' : `${selected.length} selected`}</span>
              </div>
            </>}
        </form>
      </FormHolder>
    </div>
  );
}

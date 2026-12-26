'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { Spinner } from '@/Components/Loading';
import StatusNotice from '@/Components/StatusNotice';
import { Toast } from '@/Components/toast';
import { axiosInstance, getApiErrorMessage } from '@/lib/axiosInstance';
import { formatDateTime } from '@/utils/date.mjs';

const deviceName = session => session.device || 'Unknown device';

async function fetchSessions([url]) {
  const response = await axiosInstance.get(url, { skipGlobalLoading: true, timeout: 30_000 });
  const sessions = response.data?.data;
  if (!Array.isArray(sessions)) throw new Error('Invalid session list.');
  return sessions;
}

function DeviceSession({ session, onSignOut, pending }) {
  return (
    <article className="min-w-0 rounded-xl border border-white-100 bg-most p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="min-w-0 break-words font-semibold text-most-text">{deviceName(session)}</h4>
        <button type="button" className="btn-border text-sm disabled:opacity-50"
          aria-label={`Sign out ${session.current ? 'this device' : deviceName(session)}`}
          disabled={!!pending} onClick={() => onSignOut(session)}>
          {pending === session.sessionId ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
      <dl className="mt-3 grid gap-2 text-sm tabular-nums sm:grid-cols-2 sm:gap-3 xl:grid-cols-4">
        {[
          ['Signed in', formatDateTime(session.createdAt, 'Unknown')],
          ['Last contact', formatDateTime(session.updatedAt, 'Unknown')],
          ['Expires', formatDateTime(session.expiresAt, 'Unknown')],
          ['IP address', session.ip || 'Unknown'],
        ].map(([label, value]) => (
          <div key={label} className="grid min-w-0 grid-cols-[5.5rem_minmax(0,1fr)] items-baseline sm:block">
            <dt className="text-xs text-white-600">{label}</dt>
            <dd className="break-words text-most-text sm:mt-0.5">{value}</dd>
          </div>
        ))}
      </dl>
    </article>
  );
}

export default function ActiveSessions({ userId, onSignedOut }) {
  const [pending, setPending] = useState(null);
  const { data, error, isValidating, mutate } = useSWR(
    userId ? ['/auth/sessions', userId] : null,
    fetchSessions,
    { refreshInterval: 30_000, revalidateOnFocus: true, refreshWhenHidden: false },
  );
  const current = data?.find(session => session.current);
  const others = data?.filter(session => !session.current) || [];

  async function signOut(session) {
    const message = !session
      ? 'Sign out of every browser and mobile app, including this device?'
      : session.current
        ? 'Sign out of all ERP tabs in this browser?'
        : `Sign out of ${deviceName(session)}? This session started ${formatDateTime(session.createdAt, 'at an unknown time')}.`;
    if (!await Toast.promise(message, { confirmText: session ? 'Sign out' : 'Sign out all' })) return;

    setPending(session?.sessionId || 'all');
    try {
      if (!session) {
        await axiosInstance.post('/auth/logout-all');
        onSignedOut('Signed out of all devices.');
        return;
      }
      const response = await axiosInstance.delete(`/auth/sessions/${encodeURIComponent(session.sessionId)}`);
      if (response.data?.currentSessionRevoked) {
        onSignedOut('Signed out of this browser.');
        return;
      }
      Toast.success(`Signed out of ${deviceName(session)}.`);
      await mutate(rows => rows?.filter(row => row.sessionId !== session.sessionId));
    } catch (err) {
      Toast.error(getApiErrorMessage(err, 'Unable to sign out. Please try again.'));
      if (err.response?.status === 404) await mutate();
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Signed-in devices</h2>
          <p className="text-sm text-primary-text">Each browser or mobile app has a session. Tabs in one browser share it.</p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <button type="button" className="btn-border disabled:opacity-50"
            disabled={isValidating || !!pending} onClick={() => mutate()}>
            {error ? 'Retry' : 'Refresh'}
          </button>
          <button type="button" className="rounded-lg border border-error/40 px-3 py-1.5 font-medium text-error hover:bg-error/10 disabled:opacity-50"
            disabled={!!pending} onClick={() => signOut()}>
            {pending === 'all' ? 'Signing out…' : 'Sign out all'}
          </button>
        </div>
      </header>

      {error && <StatusNotice severity="error">
        {data ? 'Could not refresh devices. The list below may be out of date.' : 'Could not load your devices. Select Retry to try again.'}
      </StatusNotice>}
      {!data && !error && <Spinner label="Loading devices…" />}
      {data?.length === 0 && !error && <StatusNotice>
        No active sessions found. Refresh the list or sign in again.
      </StatusNotice>}

      {current && (
        <section className="grid grid-cols-1 gap-2">
          <h3 className="text-sm font-semibold">This device</h3>
          <DeviceSession session={current} onSignOut={signOut} pending={pending} />
        </section>
      )}
      {!!data?.length && (
        <section className="grid grid-cols-1 gap-2">
          <h3 className="text-sm font-semibold">{current ? 'Other devices' : 'Active sessions'} ({others.length})</h3>
          {!current && <StatusNotice>We couldn’t identify this browser in the list. Check the sign-in times before signing out a device.</StatusNotice>}
          {!others.length && <p className="text-sm text-primary-text">No other devices are signed in.</p>}
          {others.map(session => (
            <DeviceSession key={session.sessionId} session={session} onSignOut={signOut} pending={pending} />
          ))}
        </section>
      )}
      {!!data?.length && <p className="text-xs text-primary-text">
        Last contact shows the most recent sign-in or automatic session renewal. All times are in IST.
      </p>}
    </div>
  );
}

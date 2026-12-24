'use client';

import { useRef, useState } from 'react';
import { useUser } from '@/context/UserContext';
import { apiClient, getApiErrorMessage } from '@/lib/axiosInstance';

function recover(key) {
  try {
    const pending = JSON.parse(sessionStorage.getItem(key));
    return pending?.requestId && pending.previewToken ? pending : null;
  } catch { return null; }
}

// Persist only a confirmed POST until acknowledged. Never replay automatically.
// The request ID survives both a dropped response and a refresh of this tab.
export default function useVoucherPosting(scope, onPosted, onError) {
  const { companyId, userId } = useUser();
  const storageKey = `sales-pending:${companyId}:${userId}:${scope}`;
  const [pending, setPending] = useState(() => recover(storageKey));
  const [posting, setPosting] = useState(false);
  const submitting = useRef(false);

  function clearPending() {
    sessionStorage.removeItem(storageKey);
    setPending(null);
  }

  async function post(request) {
    if (submitting.current) return;
    const payload = pending || request;
    if (!companyId || !userId || !payload?.requestId || !payload.previewToken) {
      onError('Refresh your session and review the voucher before posting.');
      return;
    }
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      onError('Enable browser session storage to protect this voucher against duplicate posting.');
      return;
    }
    submitting.current = true;
    setPosting(true);
    let result;
    try {
      const { data } = await apiClient.post('/api/sales', payload);
      if (!data?._id) throw new Error('Missing voucher ID');
      result = data;
    } catch (cause) {
      const status = cause.response?.status;
      if (status >= 400 && status < 500 && status !== 408) clearPending();
      else setPending(payload);
      submitting.current = false;
      setPosting(false);
      onError(getApiErrorMessage(cause));
      return;
    }
    clearPending();
    onPosted(result);
  }

  return { posting, pending, clearPending, post };
}

// src/lib/axiosInstance.js
import axios from 'axios';
import { createSessionRefresh } from './sessionRefresh.mjs';

// console.log("process.env.NEXT_PUBLIC_BACKEND_PORT", process.env.NEXT_PUBLIC_BACKEND_PORT);
// Central axios instance
const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_BACKEND_PORT,
  withCredentials: true,
});
const refreshApi = axios.create({
  baseURL: process.env.NEXT_PUBLIC_BACKEND_PORT,
  withCredentials: true,
});

let activeRequestCount = 0;

const API_ACTIVITY_EVENT = 'api:activity';

const isApiEnvelope = (value) =>
  Boolean(
    value
    && typeof value === 'object'
    && typeof value.success === 'boolean'
    && Object.prototype.hasOwnProperty.call(value, 'data')
    && value.apiVersion
  );

const emitApiActivity = () => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(API_ACTIVITY_EVENT, {
    detail: { count: activeRequestCount, active: activeRequestCount > 0 },
  }));
};

const beginApiActivity = (config = {}) => {
  if (config.skipGlobalLoading || config._activityStarted) return config;
  config._activityStarted = true;
  activeRequestCount += 1;
  emitApiActivity();
  return config;
};

const endApiActivity = (config = {}) => {
  if (!config._activityStarted) return;
  config._activityStarted = false;
  activeRequestCount = Math.max(0, activeRequestCount - 1);
  emitApiActivity();
};

const createRequestId = () => {
  try {
    return globalThis.crypto?.randomUUID?.();
  } catch {
    return null;
  }
};

const legacyPayloadFromEnvelope = (envelope) => {
  if (!envelope.success) {
    const details = envelope.error?.details ?? null;
    return {
      success: false,
      status: false,
      statusCode: envelope.statusCode,
      status_code: envelope.statusCode,
      message: envelope.message,
      code: envelope.error?.code || 'REQUEST_ERROR',
      details,
      errors: details,
      error: envelope.error,
      requestId: envelope.requestId,
    };
  }

  const data = envelope.data;
  if (Array.isArray(data)) {
    // Arrays remain arrays for legacy list screens, while `.data` also works for
    // newer screens that previously consumed `{ data: [...] }`.
    const metaProperties = Object.fromEntries(
      Object.entries(envelope.meta || {})
        .filter(([key]) => !['data', 'length'].includes(key))
        .map(([key, value]) => [key, { value, configurable: true }])
    );
    Object.defineProperties(data, {
      data: { value: data, configurable: true },
      success: { value: true, configurable: true },
      status: { value: true, configurable: true },
      message: { value: envelope.message, configurable: true },
      meta: { value: envelope.meta, configurable: true },
      ...metaProperties,
    });
    return data;
  }

  if (data && typeof data === 'object') {
    const hasDomainStatus = Object.prototype.hasOwnProperty.call(data, 'status');
    return {
      ...data,
      ...(envelope.meta || {}),
      success: true,
      // Preserve entity workflow states such as Item.status = "draft".
      // The canonical API success flag remains available as `success`.
      status: hasDomainStatus ? data.status : true,
      statusCode: envelope.statusCode,
      message: envelope.message,
      data,
      meta: envelope.meta,
      requestId: envelope.requestId,
    };
  }

  return {
    success: true,
    status: true,
    statusCode: envelope.statusCode,
    message: envelope.message,
    data,
    meta: envelope.meta,
    requestId: envelope.requestId,
  };
};

const normalizeAxiosResponse = (response) => {
  endApiActivity(response?.config);
  if (!isApiEnvelope(response?.data)) return response;

  response.api = response.data;
  response.data = legacyPayloadFromEnvelope(response.api);
  return response;
};

const normalizeAxiosError = (error) => {
  endApiActivity(error?.config);
  if (isApiEnvelope(error?.response?.data)) {
    error.api = error.response.data;
    error.response.data = legacyPayloadFromEnvelope(error.api);
  }
  return error;
};

const session = typeof window === 'undefined' ? null : createSessionRefresh(window, async () => {
  const { data } = await refreshApi.post('/auth/refresh-token', null, { timeout: 60_000 });
  return data;
});

export const startAccessTokenTimer = () => session?.start();
// Called only after an interactive login or a workspace switch. Routine
// refreshes update scheduling without disturbing other tabs.
export const setAccessTokenExpireAt = (expiry) => session?.replaceLogin(expiry);
export const clearAccessTokenTimer = () => session?.clear();
export const restoreSession = async () => {
  const observed = session.snapshot();
  // A slower tab may mount after another tab already restored the cookies.
  // Verify that hint with the API before rotating an apparently fresh session.
  if (observed > Date.now()) {
    try {
      await refreshApi.get('/auth/checkAuth', { timeout: 60_000 });
      return;
    } catch (error) {
      if (error.response?.status !== 401 && error.response?.data?.code !== 'ACCESS_TOKEN_INVALID') throw error;
    }
  }
  await session.refresh(observed);
};

// Let any pending renewal finish setting its HttpOnly cookies before logging out.
export const logoutSession = () => session.withLock(async () => {
  try {
    const response = await api.post('/auth/logout');
    if (response.data?.status) session.clear();
    return response;
  } catch (error) {
    if (error.response?.data?.code === 'LOGOUT_LOCAL_ONLY') session.clear();
    throw error;
  }
});

api.interceptors.request.use((config) => {
  const requestId = createRequestId();
  if (requestId && !config.headers?.['X-Request-ID']) {
    config.headers = config.headers || {};
    config.headers['X-Request-ID'] = requestId;
  }
  config._accessExpiry = session?.snapshot();
  config._sessionGeneration = session?.generation;
  return beginApiActivity(config);
});

refreshApi.interceptors.response.use(
  normalizeAxiosResponse,
  (error) => Promise.reject(normalizeAxiosError(error))
);

// Public authentication failures belong to the form, never to the refresh flow.
const publicAuth = /^\/auth\/(login|signup|password-reset|logout|refresh-token|invite|accept-invite|decline-invite)(?:[/?]|$)/;

api.interceptors.response.use(
  (response) => {
    normalizeAxiosResponse(response);
    // Cookies can survive a restart even when the non-secret timer hint is
    // missing. Restore the schedule using the server-verified access expiry.
    if (session && response.config?.url === '/auth/checkAuth' &&
        response.config._sessionGeneration === session.generation &&
        response.data?.accessTokenExpireAt && !session.snapshot()) {
      session.setExpiry(response.data.accessTokenExpireAt);
    }
    return response;
  },
  async (error) => {
    normalizeAxiosError(error);
    const request = error.config;
    if (!session || error.response?.status !== 401 || !request || request._retry ||
        request._sessionGeneration !== session.generation ||
        request.signal?.aborted || publicAuth.test(request.url)) {
      throw error;
    }

    request._retry = true;
    await session.refresh(request._accessExpiry);
    if (request._sessionGeneration !== session.generation) throw error;
    return api(request);
  }
);

export const getActiveRequestCount = () => activeRequestCount;

export const getApiEnvelope = (responseOrError) =>
  responseOrError?.api
  || responseOrError?.response?.api
  || (isApiEnvelope(responseOrError?.data) ? responseOrError.data : null)
  || null;

export const getApiData = (response, fallback = null) => {
  const envelope = getApiEnvelope(response);
  if (envelope) return envelope.data ?? fallback;
  return response?.data?.data ?? response?.data ?? fallback;
};

export const getApiMessage = (response, fallback = '') =>
  getApiEnvelope(response)?.message
  || response?.data?.message
  || fallback;

export const getApiErrorMessage = (error, fallback = 'Something went wrong. Please try again.') =>
  getApiEnvelope(error)?.message
  || error?.response?.data?.message
  || (error?.code === 'ERR_CANCELED' ? 'Request cancelled.' : '')
  || (error?.request && !error?.response ? 'Unable to connect to the server. Check your connection.' : '')
  || fallback;

export const getApiErrorDetails = (error) =>
  getApiEnvelope(error)?.error?.details
  ?? error?.response?.data?.details
  ?? error?.response?.data?.errors
  ?? null;

export const apiRequest = async (config) => {
  const response = await api(config);
  const envelope = getApiEnvelope(response);
  return {
    data: envelope?.data ?? response?.data?.data ?? response?.data ?? null,
    message: envelope?.message ?? response?.data?.message ?? null,
    meta: envelope?.meta ?? response?.data?.meta ?? null,
    statusCode: envelope?.statusCode ?? response.status,
    requestId: envelope?.requestId ?? response.headers?.['x-request-id'] ?? null,
    response,
  };
};

export const apiClient = {
  get: (url, config) => apiRequest({ ...config, method: 'get', url }),
  delete: (url, config) => apiRequest({ ...config, method: 'delete', url }),
  post: (url, data, config) => apiRequest({ ...config, method: 'post', url, data }),
  put: (url, data, config) => apiRequest({ ...config, method: 'put', url, data }),
  patch: (url, data, config) => apiRequest({ ...config, method: 'patch', url, data }),
};

export const axiosInstance = api;

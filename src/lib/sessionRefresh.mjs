// The cookies belong to the browser. Only their scheduling hint is shared in storage.
const EXPIRY_KEY = 'accessTokenExpireAt';
const LOCK_NAME = 'erp-session-refresh';
const EARLY_MS = 60_000;
class SessionEnded extends Error {}

function toMilliseconds(value) {
  if (!value) return null;
  const number = Number(value);
  const time = Number.isFinite(number)
    ? (number > 1e12 ? number : number * 1000)
    : Date.parse(value);
  return Number.isFinite(time) && time > 0 ? time : null;
}

export function sessionRejected(error) {
  const { status, data } = error?.response || {};
  return error instanceof SessionEnded || status === 401 || (status === 403 &&
    ['ACCOUNT_INACTIVE', 'MEMBERSHIP_INACTIVE'].includes(data?.code));
}

export function createSessionRefresh(browser, renew) {
  let expiry = null;
  let timer;
  let inFlight;
  let generation = 0;
  let failures = 0;
  // Share a signal only. A different account or company in the same browser
  // must also replace the old tab's permissions, data and pending retries.
  const changes = browser.BroadcastChannel && new browser.BroadcastChannel('erp-login-change');
  if (changes) changes.onmessage = ({ data }) => {
    if (data !== 'changed' || (!expiry && !inFlight)) return;
    generation++;
    clearTimeout(timer);
    browser.location.replace('/login');
  };

  function withLock(action) {
    const locks = browser.navigator?.locks;
    return locks ? locks.request(LOCK_NAME, action) : action();
  }

  function snapshot() {
    try {
      return toMilliseconds(browser.localStorage.getItem(EXPIRY_KEY));
    } catch {
      return expiry;
    }
  }

  function store(value) {
    try {
      if (value) browser.localStorage.setItem(EXPIRY_KEY, String(value));
      else browser.localStorage.removeItem(EXPIRY_KEY);
    } catch {
      // Cookies and this tab's timer still work when storage is unavailable.
    }
  }

  function schedule(delay) {
    clearTimeout(timer);
    const observed = expiry;
    timer = setTimeout(() => refresh(observed).catch(() => {}), delay);
  }

  function adopt(value) {
    clearTimeout(timer);
    failures = 0;
    expiry = value;
    if (expiry) schedule(Math.max(0, expiry - Date.now() - EARLY_MS));
  }

  function clear() {
    generation++;
    adopt(null);
    store(null);
  }

  function setExpiry(value) {
    const next = toMilliseconds(value);
    if (!next) return clear();
    store(next);
    adopt(next);
  }

  function replaceLogin(value) {
    generation++;
    setExpiry(value);
    changes?.postMessage('changed');
  }

  function adoptNewerExpiry(observed) {
    const latest = snapshot();
    if (!latest || latest === observed || latest <= Date.now()) return null;
    adopt(latest);
    return { accessTokenExpireAt: latest };
  }

  async function rotate(observed, started) {
    // A timer, a delayed 401 or another tab may have queued behind the winner.
    const ensureCurrent = () => {
      if (started !== generation || (observed && !snapshot())) throw new SessionEnded('Session ended.');
    };
    ensureCurrent();
    const updated = adoptNewerExpiry(observed);
    if (updated) return updated;
    let data;
    try {
      data = await renew();
      if (!toMilliseconds(data?.accessTokenExpireAt ?? data?.expiry)) throw new Error('Missing session expiry.');
    } catch (error) {
      // Without Web Locks the server still accepts only one rotation. Give
      // the winning response time to publish its expiry before signing out.
      if (!browser.navigator?.locks && error.response?.data?.code === 'REFRESH_INVALID') {
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
      ensureCurrent();
      const updated = adoptNewerExpiry(observed);
      if (updated) return updated;
      if (sessionRejected(error)) {
        clear();
        browser.dispatchEvent(new Event('auth:logout'));
      } else if (expiry) {
        // Offline, throttled and unavailable servers don't invalidate a session.
        const retryAfter = Number(error.response?.headers?.['retry-after']) * 1000;
        const backoff = Math.min(5_000 * 2 ** failures++, 60_000);
        schedule(Math.max(retryAfter || 0, error.response?.status === 429 ? 60_000 : backoff));
      }
      throw error;
    }
    ensureCurrent();
    setExpiry(data.accessTokenExpireAt ?? data.expiry);
    return data;
  }

  function refresh(observed = snapshot()) {
    if (!inFlight) {
      const started = generation;
      inFlight = withLock(() => rotate(observed, started))
        .finally(() => { inFlight = null; });
    }
    return inFlight;
  }

  function resume() {
    if (expiry && !failures && expiry - Date.now() <= EARLY_MS) {
      refresh(expiry).catch(() => {});
    }
  }

  browser.addEventListener('storage', event => {
    if ((!expiry && !inFlight) || event.key !== EXPIRY_KEY) return;
    const latest = snapshot();
    if (!latest) {
      generation++;
      adopt(null);
      browser.dispatchEvent(new Event('auth:logout'));
    } else if (latest !== expiry) {
      adopt(latest);
    }
  });
  browser.addEventListener('focus', resume);
  browser.addEventListener('online', () => {
    if (expiry && failures) refresh(expiry).catch(() => {});
    else resume();
  });
  browser.document.addEventListener('visibilitychange', () => {
    if (!browser.document.hidden) resume();
  });

  return {
    start: () => adopt(snapshot()), snapshot, setExpiry, replaceLogin, refresh, clear, withLock,
    get generation() { return generation; },
  };
}

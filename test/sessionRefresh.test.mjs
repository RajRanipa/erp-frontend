import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import axios from 'axios';
import { createSessionRefresh } from '../src/lib/sessionRefresh.mjs';
import { loginDestination } from '../src/utils/loginDestination.mjs';

const MINUTE = 60_000;
const renewed = () => ({ accessTokenExpireAt: Date.now() + 15 * MINUTE });

function tabs(t) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1_800_000_000_000 });
  const values = new Map();
  const localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
  let queue = Promise.resolve();
  const locks = {
    request(_name, callback) {
      const pending = queue.then(callback);
      queue = pending.catch(() => {});
      return pending;
    },
  };
  return () => {
    const browser = Object.assign(new EventTarget(), {
      localStorage, navigator: { locks }, document: new EventTarget(), logouts: 0,
    });
    browser.addEventListener('auth:logout', () => browser.logouts++);
    return browser;
  };
}

test('three tabs and delayed 401s use one rotation per expiry over multiple cycles', async t => {
  const newTab = tabs(t);
  const renew = t.mock.fn(async () => renewed());
  const sessions = Array.from({ length: 3 }, () => createSessionRefresh(newTab(), renew));
  sessions[0].setExpiry(renewed().accessTokenExpireAt);
  sessions.forEach(session => session.start());
  for (let cycle = 1; cycle <= 5; cycle++) {
    const observed = sessions[0].snapshot();
    t.mock.timers.tick(14 * MINUTE);
    await Promise.all(sessions.map(session => session.refresh(observed)));
    // This 401 belongs to a request sent before the successful rotation.
    await sessions[2].refresh(observed);
    assert.equal(renew.mock.callCount(), cycle);
    assert.equal(sessions[1].snapshot(), renewed().accessTokenExpireAt);
  }
});

test('an offline refresh, a 503 and a rate limit retry without dropping the session', async t => {
  const browser = tabs(t)();
  const failures = [new Error('offline'), { response: { status: 503 } },
    { response: { status: 429, headers: { 'retry-after': '90' } } }];
  const renew = t.mock.fn(async () => {
    if (failures.length) throw failures.shift();
    return renewed();
  });
  const session = createSessionRefresh(browser, renew);
  session.setExpiry(Date.now() + MINUTE);
  browser.dispatchEvent(new Event('focus'));
  await setImmediate();
  assert.equal(renew.mock.callCount(), 1);
  for (const delay of [5000, 10000, 90000]) {
    const before = renew.mock.callCount();
    t.mock.timers.tick(delay - 1);
    await setImmediate();
    assert.equal(renew.mock.callCount(), before);
    t.mock.timers.tick(1);
    await setImmediate();
    assert.equal(renew.mock.callCount(), before + 1);
  }
  assert.equal(browser.logouts, 0);
  assert.equal(session.snapshot(), renewed().accessTokenExpireAt);
});

test('a revoked refresh ends the session and stops scheduled retries across tabs', async t => {
  const newTab = tabs(t);
  const [a, b] = [newTab(), newTab()];
  const renew = t.mock.fn(async () => { throw { response: { status: 401, data: { code: 'SESSION_REVOKED' } } }; });
  const first = createSessionRefresh(a, renew);
  const second = createSessionRefresh(b, renew);
  first.setExpiry(renewed().accessTokenExpireAt);
  second.start();
  await assert.rejects(first.refresh());
  b.dispatchEvent(Object.assign(new Event('storage'), { key: 'accessTokenExpireAt' }));
  t.mock.timers.tick(30 * MINUTE);
  await setImmediate();
  assert.equal(first.snapshot(), null);
  assert.equal(renew.mock.callCount(), 1);
  assert.equal(a.logouts, 1);
  assert.equal(b.logouts, 1);
});

test('a late response cannot restart the timer after a local sign-out', async t => {
  const browser = tabs(t)();
  const pending = Promise.withResolvers();
  const session = createSessionRefresh(browser, () => pending.promise);
  session.setExpiry(renewed().accessTokenExpireAt);
  const request = session.refresh();
  await setImmediate();
  session.clear();
  pending.resolve(renewed());
  await assert.rejects(request, /Session ended/);
  assert.equal(session.snapshot(), null);
});

test('a company or login change invalidates pending requests in other tabs without sharing credentials', async t => {
  const newTab = tabs(t);
  const channels = [];
  class Channel {
    constructor() { channels.push(this); }
    postMessage(data) {
      assert.equal(data, 'changed');
      channels.filter(c => c !== this).forEach(c => c.onmessage({ data }));
    }
  }
  const replace = t.mock.fn();
  const browser = () => Object.assign(newTab(), { BroadcastChannel: Channel, location: { replace } });
  const gate = Promise.withResolvers();
  const other = createSessionRefresh(browser(), () => gate.promise);
  const current = createSessionRefresh(browser(), renewed);
  current.setExpiry(renewed().accessTokenExpireAt);
  other.start();
  const pending = other.refresh();
  await setImmediate();
  assert.equal(replace.mock.callCount(), 0);
  const expiry = renewed().accessTokenExpireAt + MINUTE;
  current.replaceLogin(expiry);
  gate.resolve(renewed());
  await assert.rejects(pending, /Session ended/);
  assert.equal(replace.mock.callCount(), 1);
  assert.equal(replace.mock.calls[0].arguments[0], '/login');
  assert.equal(current.snapshot(), expiry);
});

test('sign-out in another tab cancels a pending restore before the app timer has started', async t => {
  const newTab = tabs(t);
  const browser = newTab();
  const pending = Promise.withResolvers();
  const restore = createSessionRefresh(browser, () => pending.promise);
  const other = createSessionRefresh(newTab(), renewed);
  other.setExpiry(Date.now() - MINUTE);
  const request = restore.refresh();
  await setImmediate();
  other.clear();
  browser.dispatchEvent(Object.assign(new Event('storage'), { key: 'accessTokenExpireAt' }));
  pending.resolve(renewed());
  await assert.rejects(request, /Session ended/);
  assert.equal(restore.snapshot(), null);
  assert.equal(browser.logouts, 1);
});

test('logout waits for pending cookie rotation, then prevents queued timers from rotating again', async t => {
  const newTab = tabs(t);
  const pending = Promise.withResolvers();
  const renew = t.mock.fn(() => pending.promise);
  const first = createSessionRefresh(newTab(), renew);
  const second = createSessionRefresh(newTab(), renew);
  first.setExpiry(Date.now() + MINUTE);
  const rotation = first.refresh();
  const logout = second.withLock(async () => second.clear());
  const queued = second.refresh();
  await setImmediate();
  assert.ok(first.snapshot());
  pending.resolve(renewed());
  await Promise.all([rotation, logout, assert.rejects(queued, /Session ended/)]);
  assert.equal(renew.mock.callCount(), 1);
  assert.equal(first.snapshot(), null);
});

test('without Web Locks a late stale-token rejection can adopt the winning expiry', async t => {
  const newTab = tabs(t);
  const browser = newTab();
  delete browser.navigator.locks;
  const stale = createSessionRefresh(browser, async () => {
    throw { response: { status: 401, data: { code: 'REFRESH_INVALID' } } };
  });
  stale.setExpiry(Date.now() + 2 * MINUTE);
  const result = stale.refresh();
  await setImmediate();
  const winner = createSessionRefresh(newTab(), renewed);
  winner.setExpiry(renewed().accessTokenExpireAt);
  t.mock.timers.tick(1500);
  assert.equal((await result).accessTokenExpireAt, winner.snapshot());
  assert.equal(browser.logouts, 0);
});

test('Axios retries protected requests once and leaves login and OTP errors with the form', async t => {
  const browser = tabs(t)();
  globalThis.window = browser;
  const original = axios.defaults.adapter;
  t.after(() => {
    axios.defaults.adapter = original;
    delete globalThis.window;
  });
  const calls = [];
  axios.defaults.adapter = async config => {
    calls.push(config.url);
    if (config.url === '/auth/refresh-token') {
      return { config, status: 200, data: { apiVersion: '1.0', success: true, data: renewed() } };
    }
    if (config.url === '/auth/checkAuth' && config._retry) {
      return { config, status: 200, data: { status: true } };
    }
    throw { config, response: { status: 401, data: { message: 'Rejected' } } };
  };
  const { axiosInstance: api, getActiveRequestCount } = await import('../src/lib/axiosInstance.js');
  for (const url of ['/auth/login', '/auth/login/verify-otp', '/auth/password-reset/start']) {
    await assert.rejects(api.post(url), err => err.response.data.message === 'Rejected');
  }
  assert.equal(calls.length, 3);
  await Promise.all([api.get('/auth/checkAuth'), api.get('/auth/checkAuth')]);
  assert.equal(calls.filter(url => url === '/auth/refresh-token').length, 1);
  await assert.rejects(api.get('/api/always-unauthorized'));
  assert.equal(calls.filter(url => url === '/api/always-unauthorized').length, 2);
  assert.equal(getActiveRequestCount(), 0);
  assert.equal(browser.logouts, 0);
});

test('session recovery keeps the BOM view and only returns to an internal destination', () => {
  const origin = 'https://erp.example.test';
  const item = '/items/catalog/example?view=bom';
  assert.equal(loginDestination(item, origin), item);
  for (const invalid of [null, '//example.test', 'https://example.test', '/\\example.test', '/a/..//example.test', '/login?restore=1']) {
    assert.equal(loginDestination(invalid, origin), null);
  }
});

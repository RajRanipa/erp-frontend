import assert from 'node:assert/strict';
import test from 'node:test';
import { formatDate, formatDateTime, formatTime } from '../src/utils/date.mjs';

test('formats a timestamp in India time with the ERP date and clock formats', () => {
  const timestamp = '2026-02-01T17:52:03.000Z';
  assert.equal(formatDateTime(timestamp), '01/02/2026 11:22:03 PM');
  assert.equal(formatDate(timestamp), '01/02/2026');
  assert.equal(formatTime(timestamp), '11:22:03 PM');
  assert.equal(formatDateTime('2026-01-31T18:30:00Z'), '01/02/2026 12:00:00 AM');
});

test('preserves values entered as a calendar date or local clock time', () => {
  assert.equal(formatDate('2026-02-01'), '01/02/2026');
  assert.equal(formatDateTime('2026-02-01'), '01/02/2026');
  assert.equal(formatTime('08:09'), '08:09:00 AM');
  assert.equal(formatTime('12:00:00'), '12:00:00 PM');
  assert.equal(formatDateTime('2026-02-01T23:22:03'), '01/02/2026 11:22:03 PM');
});

test('uses the requested fallback for missing or invalid values', () => {
  assert.equal(formatDate('2026-02-30'), '—');
  assert.equal(formatTime('23:60', 'Time unavailable'), 'Time unavailable');
  assert.equal(formatDateTime(null, ''), '');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { formatDisplayName } from '../src/utils/displayName.mjs';

test('uppercases lowercase name initials including hyphenated and Unicode names', () => {
  assert.equal(formatDisplayName('raj patel'), 'Raj Patel');
  assert.equal(formatDisplayName('orwool blanket'), 'Orwool Blanket');
  assert.equal(formatDisplayName('jean-luc élodie'), 'Jean-Luc Élodie');
  assert.equal(formatDisplayName('raj Patel'), 'Raj Patel');
});

test('keeps chosen capitalization, acronyms, spacing and email fallbacks', () => {
  assert.equal(formatDisplayName('McDonald  QC iPhone'), 'McDonald  QC iPhone');
  assert.equal(formatDisplayName('raj@example.com'), 'raj@example.com');
  assert.equal(formatDisplayName('raj-patel@my-company.com'), 'raj-patel@my-company.com');
  assert.equal(formatDisplayName('42x Ørsted'), '42x Ørsted');
  assert.equal(formatDisplayName(null), '');
});

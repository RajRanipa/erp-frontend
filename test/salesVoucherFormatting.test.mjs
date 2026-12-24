import assert from 'node:assert/strict';
import test from 'node:test';
import { amountInWords, ledgerLabel, taxGroups, voucherToday } from '../src/Components/Sales/voucherFormatting.mjs';

test('voucher day changes at midnight in India independent of the browser timezone', () => {
  assert.equal(voucherToday(new Date('2026-03-31T18:29:59Z')), '2026-03-31');
  assert.equal(voucherToday(new Date('2026-03-31T18:30:00Z')), '2026-04-01');
});

test('printed totals retain integer paise and Indian lakh and crore grouping', () => {
  assert.equal(amountInWords(1), 'INR zero and one paisa only');
  assert.equal(amountInWords(100), 'INR one only');
  assert.equal(amountInWords(10520075), 'INR one lakh five thousand two hundred and seventy five paise only');
  assert.equal(amountInWords(3600000007), 'INR three crore sixty lakh and seven paise only');
  assert.equal(amountInWords(20.5), '');
});

test('HSN and tax rate grouping preserves original rounded paise', () => {
  const line = { hsn: '68061000', gstRate: 18, taxablePaise: 7, cgstPaise: 1, sgstPaise: 1, igstPaise: 0 };
  const groups = taxGroups([line, line, { ...line, hsn: '68062000' }, { ...line, gstRate: 5 }]);
  assert.equal(groups.length, 3);
  assert.equal(groups[0].taxablePaise, 14);
  assert.equal(groups[0].cgstPaise, 2);
  assert.equal(groups[0].sgstPaise, 2);
  assert.equal(line.cgstPaise, 1);
  assert.equal(ledgerLabel('OUTPUT_UTGST'), 'Output UTGST');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { rollBarcodeModules } from '../src/lib/rollBarcode.mjs';

test('encodes 16 digits including leading zeros using the compact Code 128 C symbols', () => {
  const modules = rollBarcodeModules('0012345678900012');
  assert.equal(modules.length, 123);
  assert.match(modules, /^1101001110011011001100[01]+1100011101011$/);
});

test('does not encode trace URLs or incomplete serials', () => {
  assert.equal(rollBarcodeModules('https://erp.example/trace/0012345678900012'), '');
  assert.equal(rollBarcodeModules('123'), '');
});

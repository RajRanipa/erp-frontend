import test from 'node:test';
import assert from 'node:assert/strict';
import { hasDispatchBalances, truckLines } from '../src/utils/salesOrderDispatch.mjs';

const blanket = (shipped, assigned) => ({
  itemId: 'blanket', name: 'Blanket', baseUom: 'roll', quantity: 300,
  dispatchedQuantity: shipped, assignedQuantity: assigned, remainingQuantity: 300 - shipped,
  assignableQuantity: 300 - shipped - assigned,
});

test('one 300-roll line can be assigned as truck targets 180 and 120 without offering allocated stock again', () => {
  assert.deepEqual(truckLines({ lines: [blanket(0, 0)] }, ['180']), [{ lineIndex: 0, quantity: 180 }]);
  assert.throws(() => truckLines({ lines: [blanket(0, 180)] }, ['180']), /only 120 roll/);
  assert.deepEqual(truckLines({ lines: [blanket(180, 0)] }, ['120']), [{ lineIndex: 0, quantity: 120 }]);
  assert.throws(() => truckLines({ lines: [blanket(180, 120)] }, ['1']), /only 0 roll/);
  assert.throws(() => truckLines({ lines: [blanket(300, 0)] }, ['1']), /only 0 roll/);
});

test('omitting a product preserves server line indices, including different packing of the same SKU', () => {
  const order = { lines: [{ ...blanket(0, 0), packingOptionId: 'bag' }, { ...blanket(0, 0), packingOptionId: 'box' }] };
  assert.deepEqual(truckLines(order, ['', '12']), [{ lineIndex: 1, quantity: 12 }]);
  assert.throws(() => truckLines(order, ['', 0]), /at least one/);
});

test('validates count versus measured quantities and fails closed without current server balances', () => {
  for (const quantity of [-1, '1.5', 'not a number']) {
    assert.throws(() => truckLines({ lines: [blanket(0, 0)] }, [quantity]), /whole quantity/);
  }
  const order = { lines: [{ ...blanket(0, 0), baseUom: 'kg' }] };
  assert.deepEqual(truckLines(order, ['23.123456']), [{ lineIndex: 0, quantity: 23.123456 }]);
  assert.throws(() => truckLines(order, ['0.1234567']), /6 decimal places/);
  const legacy = { lines: [{ quantity: 300 }] };
  assert.equal(hasDispatchBalances(legacy), false);
  assert.throws(() => truckLines(legacy, [180]), /Refresh/);
});

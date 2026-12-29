import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packingTypeName, packingCapacity, packingInventoryLabel } from '../src/utils/packingDisplay.mjs';
import { defaultPackingId, findPackingChoice, orderLineKey, packingChoices, salesLinePayload, usedPackingChoiceIds } from '../src/utils/salesOrderPacking.mjs';

const box = { _id: 'outer', revision: 2, label: 'corrugated box · ITEM_ORE_023', unitsPerPack: 4 };
const bag = { _id: 'base-bom', revision: 1, label: 'Plastic bag only', baseOnly: true, isDefault: true, packingSource: 'BOM', unitsPerPack: 1 };
const woven = { _id: 'woven', revision: 1, label: 'woven bag · plain', unitsPerPack: 2 };
const item = { _id: 'item', packingOptions: [box, bag, woven] };

test('BOM bag is shown first and optional outer packing is never implicitly selected', () => {
  assert.deepEqual(packingChoices(item), [bag, box, woven]);
  assert.equal(defaultPackingId(item), 'base-bom');
  assert.equal(defaultPackingId({ packingOptions: [box] }), '');
  assert.equal(defaultPackingId({ packingOptions: [{ ...bag, isDefault: undefined }, box] }), '');
  assert.equal(defaultPackingId({ packingOptions: [{ ...bag, isDefault: false }, box] }), '');
});

test('a used default is not silently replaced by an outer pack', () => {
  const lines = [
    { key: 0, itemId: 'item', packingOptionId: bag._id },
    { key: 1, itemId: 'item', packingOptionId: woven._id },
    { key: 2, itemId: 'another item', packingOptionId: box._id },
  ];
  assert.deepEqual([...usedPackingChoiceIds(lines, 'item', 1)], [bag._id]);
  assert.equal(defaultPackingId(item, usedPackingChoiceIds(lines, 'item', 1)), '');
  assert.equal(findPackingChoice(item, 'retired'), null);
});

test('same SKU with another packing is distinct and the API receives the selected revision', () => {
  assert.notEqual(orderLineKey('item', bag._id), orderLineKey('item', box._id));
  assert.equal(orderLineKey('item', undefined), orderLineKey('item', ''));
  assert.deepEqual(salesLinePayload({
    item, itemId: item._id, packingOptionId: box._id, quantity: '50',
  }), { itemId: 'item', packingOptionId: 'outer', packingOptionRevision: 2, quantity: 50 });
});

test('packing type displays no material SKU or duplicated capacity, including legacy labels', () => {
  assert.equal(packingTypeName(box), 'Corrugated box');
  assert.equal(packingTypeName('corrugated box · ITEM_ORE_023 · 1 roll per pack'), 'Corrugated box');
  assert.equal(packingInventoryLabel('corrugated box · ITEM_ORE_023 · 1 roll/pack'), 'Corrugated box · 1 roll per pack');
  assert.equal(packingTypeName('woven bag · Plain · W-BAG-01'), 'Woven bag · plain');
  assert.equal(packingTypeName('ITEM_ORE_023'), '');
  assert.equal(packingTypeName({ ...bag, label: 'Plastic Bag · BAG-001' }), 'Plastic bag only');
  assert.equal(packingCapacity(box, 'roll'), '4 rolls per pack');
  assert.equal(packingCapacity(bag, 'roll'), '1 roll per pack');
});

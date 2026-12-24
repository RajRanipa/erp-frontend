import test from 'node:test';
import assert from 'node:assert/strict';
import { editPackingOption, preparePackingOption } from '../src/Components/Items/packingOptionForm.mjs';

const box = {
  _id: 'box-small', name: 'Box Plain', sku: 'BOX-SMALL', status: 'active', familyId: { code: 'BOX' },
  attributes: [{ code: 'brand_type', normalizedValue: 'plain' }], baseUom: 'nos',
  capabilities: { inventory: true, consumable: true },
};
const draft = { material: box, unitsPerPack: '2', revision: 0 };
const stored = { _id: 'row-1', packingItemId: box, unitsPerPack: 2, revision: 4, active: false, selectable: true };
const prepare = (patch, existing = []) => preparePackingOption({ ...draft, ...patch }, existing);

test('saves active Item Master packaging and requires a replacement for old inactive selections', () => {
  assert.deepEqual(prepare({ material: { ...box, name: 'Custom wrap' } }).payload, {
    packingItemId: box._id, unitsPerPack: 2, hmiPackingType: null, expectedRevision: 0, active: true,
  });
  for (const status of ['draft', 'in_review', 'returned', 'approved', 'blocked', 'archived']) {
    const material = { ...box, name: 'Custom wrap', status };
    assert.equal(prepare({ material }).payload, null);
    assert.equal(editPackingOption({ ...stored, packingItemId: material, selectable: false }).material, null);
  }
  assert.equal(prepare({ material: null }).payload, null);
  for (const unitsPerPack of ['', '1.5', 0, -1, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(prepare({ unitsPerPack }).payload, null);
  }
});

test('capacity and item ID identify duplicates and distinguish different packaging SKUs with the same name', () => {
  assert.equal(prepare({}, [stored]).duplicate, true);
  assert.equal(prepare({ unitsPerPack: 3 }, [stored]).duplicate, false);
  assert.equal(prepare({ material: { ...box, _id: 'box-large' } }, [stored]).duplicate, false);
  assert.deepEqual(preparePackingOption(editPackingOption(stored), [stored]).payload, {
    optionId: stored._id, packingItemId: box._id, unitsPerPack: 2, hmiPackingType: null, active: true, expectedRevision: 4,
  });
});

test('older outer mappings can be reactivated with their original material', () => {
  const oldOuter = { ...stored, packingItemId: null, outerItemId: box, materialFamily: 'BOX' };
  assert.equal(prepare({}, [oldOuter]).duplicate, true);
  assert.equal(preparePackingOption(editPackingOption(oldOuter), [oldOuter]).payload.packingItemId, box._id);
});

test('existing mappings for BOM components require a new packaging choice when edited', () => {
  for (const packingItemId of [null, { _id: 'bom-bag', status: 'active' }]) {
    const base = editPackingOption({ ...stored, packingItemId, outerItemId: null, baseOnly: true, selectable: false });
    assert.equal(base.material, null);
    assert.equal(preparePackingOption(base, []).payload, null);
    assert.deepEqual(preparePackingOption({ ...base, material: box }, []).payload, {
      optionId: stored._id, packingItemId: box._id, unitsPerPack: 2, hmiPackingType: null, expectedRevision: 4, active: true,
    });
  }
});

test('an existing manual option can be mapped, edited and returned to manual use', () => {
  const types = [{ value: 5, label: 'Box – Plain', family: 'BOX', brand: 'plain' }];
  const row = { ...stored, active: true, choiceCode: 107 };
  const editor = editPackingOption(row);
  assert.equal(editor.hmiPackingType, null);
  const mapped = preparePackingOption({ ...editor, hmiPackingType: 5 }, [row], types);
  assert.deepEqual(mapped.payload, {
    optionId: row._id, expectedRevision: 4, active: true, unitsPerPack: 2,
    packingItemId: box._id, hmiPackingType: 5,
  });
  const updated = { ...row, hmiPackingType: 5, revision: 5 };
  assert.equal(editPackingOption(updated).hmiPackingType, 5);
  const cleared = preparePackingOption({ ...editPackingOption(updated), hmiPackingType: null }, [updated], types);
  assert.equal(cleared.payload.hmiPackingType, null);
  assert.equal(cleared.payload.expectedRevision, 5);
});

test('an active HMI type and capacity identify a single compatible stock material', () => {
  const types = [{ value: 5, label: 'Box – Plain', family: 'BOX', brand: 'plain' }];
  const mapped = { ...draft, hmiPackingType: 5 };
  const another = { ...stored, active: true, packingItemId: { ...box, _id: 'other-box' }, hmiPackingType: 5 };
  const conflict = preparePackingOption(mapped, [another], types);
  assert.equal(conflict.payload, null);
  assert.match(conflict.mappingError, /already uses/);
  assert.ok(preparePackingOption(mapped, [{ ...another, active: false }], types).payload);
  assert.ok(preparePackingOption(mapped, [{ ...another, unitsPerPack: 1 }], types).payload);
  for (const material of [
    { ...box, attributes: [] }, { ...box, familyId: { code: 'WOVEN_BAG' } },
    { ...box, baseUom: 'kg' }, { ...box, capabilities: { inventory: true, consumable: false } },
  ]) {
    const invalid = preparePackingOption({ ...mapped, material }, [], types);
    assert.equal(invalid.payload, null);
    assert.ok(invalid.mappingError);
  }
  assert.equal(preparePackingOption({ ...mapped, hmiPackingType: 1 }, [], types).payload, null);
  assert.equal(preparePackingOption({ ...mapped, unitsPerPack: 32768 }, [], types).payload, null);
  assert.ok(preparePackingOption({ ...draft, unitsPerPack: 32768 }, [], types).payload);
});

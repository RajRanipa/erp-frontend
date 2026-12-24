import test from 'node:test';
import assert from 'node:assert/strict';
import { editPackingOption, preparePackingOption } from '../src/Components/Items/packingOptionForm.mjs';

const box = { _id: 'box-small', name: 'Box Plain', sku: 'BOX-SMALL', status: 'active' };
const draft = { material: box, unitsPerPack: '2', revision: 0 };
const stored = { _id: 'row-1', packingItemId: box, unitsPerPack: 2, revision: 4, active: false, selectable: true };
const prepare = (patch, existing = []) => preparePackingOption({ ...draft, ...patch }, existing);

test('saves active Item Master packaging and requires a replacement for old inactive selections', () => {
  assert.deepEqual(prepare({ material: { ...box, name: 'Custom wrap' } }).payload, {
    packingItemId: box._id, unitsPerPack: 2, expectedRevision: 0, active: true,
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
    optionId: stored._id, packingItemId: box._id, unitsPerPack: 2, active: true, expectedRevision: 4,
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
      optionId: stored._id, packingItemId: box._id, unitsPerPack: 2, expectedRevision: 4, active: true,
    });
  }
});

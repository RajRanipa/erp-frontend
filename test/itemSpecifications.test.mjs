import assert from 'node:assert/strict';
import test from 'node:test';
import { itemSpecification, itemSpecificationText } from '../src/utils/itemSpecifications.mjs';

test('catalog rows put temperature, density and length/width/thickness in order', () => {
  const item = {
    familyId: { code: 'BLANKET' },
    attributes: [
      { code: 'width', displayValue: '610 mm' },
      { code: 'thickness', valueNumber: 25 },
      { code: 'density', displayValue: '64 kg/m3' },
      { code: 'classification_temperature', displayValue: '1260 ˚C' },
      { code: 'length', normalizedValue: '7300' },
      { code: 'chemical_grade', normalizedValue: 'standard' },
    ],
  };
  assert.equal(itemSpecificationText(item), '1260°C, 64 kg/m³, 7300 × 610 × 25 mm, standard');
  assert.equal(itemSpecification(item)[0].tone, 'regular');
});

test('both legacy reports and catalogue rows use the 1260°C boundary', () => {
  const cases = [[1200, 'low'], [1259.9, 'low'], [1260, 'regular'], [1260.1, 'high'], [1425, 'high']];
  for (const [temperature, tone] of cases) {
    const report = { temperatureValue: temperature, densityValue: 80, dimensions: { length: 10, width: 7, thickness: 3 } };
    const catalog = { attributes: [{ code: 'classification_temperature', valueNumber: temperature, unit: '°C' }] };
    assert.equal(itemSpecification(report)[0].tone, tone);
    assert.equal(itemSpecification(catalog)[0].tone, tone);
  }
  assert.equal(itemSpecification({ temperature: { value: 1250, unit: '°F' } })[0].tone, '');
});

test('missing product specs remain explicitly unrecorded, not made-up measurements', () => {
  const product = { familyCode: 'BOARD', density: { value: 80 } };
  assert.equal(itemSpecificationText(product, { showMissing: true }), 'Temperature not recorded, 80 kg/m³, Size not recorded');
  assert.equal(itemSpecificationText({ attributes: [{ code: 'grade', displayValue: 'Grade B' }] }, { showMissing: true }), 'Grade B');
});

test('select and report display never include inventory balances', () => {
  assert.equal(itemSpecificationText({ grade: 'Grade B', available: 20, packingStock: [{ available: 1 }] }), 'Grade B');
});

test('serial receipt snapshots use the same specification display', () => {
  assert.equal(itemSpecificationText({ specifications: [
    { code: 'classification_temperature', value: '1260', unit: '°C' },
    { code: 'density', value: '64', unit: 'kg/m³' },
    { code: 'width', value: '610', unit: 'mm' },
    { code: 'length', value: '7300', unit: 'mm' },
    { code: 'thickness', value: '25', unit: 'mm' },
  ] }), '1260°C, 64 kg/m³, 7300 × 610 × 25 mm');
});

test('mixed units get an explicit unit per measurement and bag dimensions are shown in length/width order', () => {
  const item = { attributes: [{ code: 'length', unit: 'mm', valueNumber: 7300 }, { code: 'width', unit: 'in', valueNumber: 24 }] };
  assert.equal(itemSpecificationText(item), '7300 mm × 24 in');
  assert.equal(itemSpecificationText({ attributes: [
    { code: 'bag_width_in', valueNumber: 22 }, { code: 'bag_length_in', valueNumber: 45 },
  ] }), '45 × 22 in');
});

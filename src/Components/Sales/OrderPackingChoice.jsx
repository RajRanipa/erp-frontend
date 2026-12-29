'use client';

import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';
import { packingCapacity, packingTypeName } from '@/utils/packingDisplay.mjs';
import { findPackingChoice, packingChoices } from '@/utils/salesOrderPacking.mjs';

export default function OrderPackingChoice({ item, name, value, unavailable, onChange }) {
  const choices = packingChoices(item);
  if (!choices.length) return null;
  const selected = findPackingChoice(item, value);
  const options = choices.filter(option => !unavailable.has(String(option._id)) || String(option._id) === value)
    .map(option => {
      const type = packingTypeName(option) || 'Packing option';
      return {
        value: String(option._id),
        label: [type, packingCapacity(option, item.baseUom)].filter(Boolean).join(' · '),
      };
    });
  const hasStandard = choices.some(option => option.isDefault === true || option.baseOnly === true);
  return <div>
    <AdaptiveSelectInput label="Packing" name={name} value={value} onChange={onChange}
      options={options} placeholder="Choose packing" required
      disabled={options.length === 0} parent_className="mb-1" />
    {options.length === 0
      ? <p className="text-sm text-secondary-text">All packing choices for this item are already used. Update an existing line or select another item.</p>
      : <p className="text-sm text-secondary-text">{selected?.isDefault === true || selected?.packingSource === 'BOM'
        ? 'Standard BOM packing. No outer box or woven bag will be added.'
        : hasStandard
          ? 'Use plastic bag only for standard packing, or choose the outer packing the customer requested.'
          : 'Choose the packing the customer requested.'}</p>}
  </div>;
}

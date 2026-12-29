// This is presentation only. Use the packing option ID or the recorded lot
// packing key, never the displayed type, to identify stock or an order line.
const descriptors = /^(?:plain|branded|unbranded|printed|unprinted)$/i;
const machineCode = /^(?=[^\s]+$)(?=.*\d)[a-z0-9]+(?:[-_./][a-z0-9]+)+$/i;
const capacityNote = /^(\d+\s+(?:rolls?|pieces?|units?|boxes?|bags?|boards?|nos|pcs|pc))\s*(?:\/\s*|\s+per\s+)pack$/i;

export function packingTypeName(value) {
  const entry = typeof value === 'string' ? { label: value } : value;
  if (!entry) return '';
  if (entry.baseOnly === true || entry.packingSource === 'BOM') return 'Plastic bag only';
  const label = entry.packingTypeLabel || entry.packingLabel || entry.label || '';
  if (typeof label !== 'string') return '';
  const [type, ...suffixes] = label.trim().split(/\s*·\s*/);
  if (!type || machineCode.test(type)) return '';
  const name = type.replace(/^\p{Ll}/u, initial => initial.toUpperCase());
  const variant = suffixes.find(part => descriptors.test(part));
  return variant ? `${name} · ${variant.toLowerCase()}` : name;
}

export function packingCapacity(value, unit) {
  const count = Number(value?.unitsPerPack);
  if (!Number.isInteger(count) || count <= 0) return '';
  const raw = String(unit || 'unit').trim();
  const plural = { roll: 'rolls', piece: 'pieces', unit: 'units', bag: 'bags', board: 'boards', box: 'boxes' }[raw];
  return `${count} ${count === 1 ? raw : plural || raw} per pack`;
}

export function packingInventoryLabel(value) {
  const type = packingTypeName(value);
  const label = typeof value === 'string' ? value : value?.packingLabel;
  const legacy = typeof label === 'string' ? label.trim().split(/\s*·\s*/)
    .map(fragment => capacityNote.exec(fragment)).find(Boolean)?.[1] : null;
  return type && legacy ? `${type} · ${legacy} per pack` : type;
}

export const mapPacking = packing => {
  const attributes = Array.isArray(packing?.attributes) ? packing.attributes : [];
  const grade = attributes.find(attribute => attribute.code === 'grade')?.displayValue;
  return [...new Set([packing?.name, grade, packing?.brandType, packing?.productColor].filter(Boolean))].join(' · ') || '—';
};

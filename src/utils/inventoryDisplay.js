const quantityFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 3,
});

const countedUnits = new Set(['roll', 'rolls', 'nos', 'pcs', 'pc', 'piece', 'pieces', 'unit', 'units', 'bag', 'bags', 'box', 'boxes']);

export function wholeStockQuantity(item) {
  return Boolean(item?.serialTracked ?? item?.trackingPolicy?.serialTracked) || countedUnits.has(String(item?.baseUom || '').toLowerCase());
}

export function validStockQuantity(value, item) {
  const quantity = Number(value);
  return wholeStockQuantity(item) ? Number.isSafeInteger(quantity) && quantity > 0
    : Number.isFinite(quantity) && quantity >= 0.000001;
}

export const formatInventoryQuantity = value => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? quantityFormatter.format(numeric) : '0';
};

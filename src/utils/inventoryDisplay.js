import { formatDate } from './date';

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

const ATTRIBUTE_ORDER = [
  'classification_temperature',
  'density',
  'length',
  'width',
  'thickness',
];

const attributeValue = attribute => {
  const rawValue = String(attribute?.displayValue ?? attribute?.normalizedValue ?? '').trim();
  const value = formatDate(attribute?.valueDate ?? rawValue, rawValue);
  const unit = String(attribute?.unit || '').trim();
  if (!value || !unit) return value;
  const normalizedValue = value.toLocaleLowerCase();
  const normalizedUnit = unit.toLocaleLowerCase();
  return normalizedValue.includes(normalizedUnit) ? value : `${value} ${unit}`;
};

export const formatInventoryQuantity = value => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? quantityFormatter.format(numeric) : '0';
};

export const formatItemSpecification = item => {
  const attributes = Array.isArray(item?.attributes) ? item.attributes : [];
  if (!attributes.length) return '—';
  const byCode = new Map(attributes.map(attribute => [attribute.code, attribute]));
  const temperature = attributeValue(byCode.get('classification_temperature'));
  const density = attributeValue(byCode.get('density'));
  const dimensions = ['length', 'width', 'thickness']
    .map(code => attributeValue(byCode.get(code)))
    .filter(Boolean)
    .join(' × ');
  const used = new Set(ATTRIBUTE_ORDER);
  const remaining = attributes
    .filter(attribute => !used.has(attribute.code))
    .map(attributeValue)
    .filter(Boolean);
  return [temperature, density, dimensions, ...remaining].filter(Boolean).join(' · ') || '—';
};

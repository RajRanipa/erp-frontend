import { formatDate } from './date.mjs';

const dimensions = ['length', 'width', 'thickness'];
const bagDimensions = ['bag_length_in', 'bag_width_in'];
const coreCodes = new Set(['classification_temperature', 'density', ...dimensions, ...bagDimensions]);
const finishedFamilies = new Set(['BLANKET', 'BOARD', 'MODULE', 'MODULE_STRIP', 'BULK']);

export const isCoreSpecification = code => coreCodes.has(code);

const hasValue = value => value != null && String(value).trim() !== '';
const firstValue = (...values) => values.find(hasValue);
const sameFamilyCode = item => String(item?.familyId?.code || item?.family?.code || item?.familyCode || '').toUpperCase();
const canonicalUnit = raw => {
  const text = String(raw || '').trim();
  if (/^(?:[°˚º]\s*)?c(?:elsius)?$/i.test(text) || /^deg(?:rees?)?\s*c$/i.test(text)) return '°C';
  if (/^kg\s*\/\s*m(?:³|\^?3)$/i.test(text)) return 'kg/m³';
  return text;
};

export function displayAttribute(attribute) {
  if (hasValue(attribute?.valueDate)) return formatDate(attribute.valueDate, '');
  return firstValue(attribute?.displayValue, attribute?.normalizedValue,
    attribute?.valueString, attribute?.valueNumber, attribute?.value) ?? '';
}

function measurement(source, fallbackUnit) {
  const object = source !== null && typeof source === 'object' ? source : null;
  const raw = object ? displayAttribute(object) : source;
  if (!hasValue(raw)) return null;
  const text = String(raw).trim();
  const match = text.match(/^(-?\d+(?:\.\d+)?(?:,\d+)?)\s*(.*?)$/u);
  if (match) return { value: match[1], unit: canonicalUnit(match[2] || object?.unit || fallbackUnit) };
  return { value: text, unit: canonicalUnit(object?.unit) };
}

function measurementText(part) {
  if (!part) return '';
  if (!part.unit) return part.value;
  if (part.unit === '°C') return `${part.value}°C`;
  return `${part.value} ${part.unit}`;
}

export function temperatureTone(part) {
  if (!part || part.unit !== '°C') return '';
  const value = Number(part.value.replace(',', '.'));
  if (!Number.isFinite(value)) return '';
  return value < 1260 ? 'low' : value === 1260 ? 'regular' : 'high';
}

function dimensionText(parts) {
  const present = parts.filter(Boolean);
  if (!present.length) return '';
  if (present.every(part => part.unit === present[0].unit)) {
    return [present.map(part => part.value).join(' × '), present[0].unit].filter(Boolean).join(' ');
  }
  return present.map(measurementText).join(' × ');
}

const part = (key, text, tone = '') => ({ key, text, tone });

/** Normalise item attributes and the production/report DTO into one display order. */
export function itemSpecification(item, { includeExtras = true, showMissing = false } = {}) {
  if (!item) return [];
  const attributes = Array.isArray(item.attributes) && item.attributes.length ? item.attributes
    : Array.isArray(item.specifications) ? item.specifications : [];
  const byCode = new Map(attributes.map(attribute => [attribute.code, attribute]));
  const classification = measurement(byCode.get('classification_temperature'), '°C')
    || measurement(item.temperature ?? item.temperatureValue, '°C');
  const density = measurement(byCode.get('density'), 'kg/m³')
    || measurement(item.density ?? item.densityValue, 'kg/m³');
  const actualDimensions = item.dimension || item.dimensions || {};
  const inchBag = bagDimensions.some(code => byCode.has(code));
  const size = dimensionText(inchBag
    ? bagDimensions.map(code => measurement(byCode.get(code), 'in'))
    : dimensions.map(code => measurement(byCode.get(code), 'mm')
      || measurement(actualDimensions[code], actualDimensions.unit || 'mm')));
  const sizeCode = hasValue(item.sizeCode) && Number(item.sizeCode) !== 0 ? `Size code ${item.sizeCode}` : '';
  const missing = showMissing && (finishedFamilies.has(sameFamilyCode(item)) || Boolean(classification && (density || size)));
  const extra = includeExtras ? attributes.filter(attr => !isCoreSpecification(attr.code)).map(attr => {
    const text = attr.valueDate ? displayAttribute(attr) : measurementText(measurement(attr));
    return part(attr.code, text);
  }) : [];

  return [
    part('temperature', measurementText(classification) || (missing ? 'Temperature not recorded' : ''), temperatureTone(classification)),
    part('density', measurementText(density) || (missing ? 'Density not recorded' : '')),
    part('dimensions', size || sizeCode || (missing ? 'Size not recorded' : '')),
    ...extra,
    ...(includeExtras && hasValue(item.grade) && !attributes.some(attr => ['grade', 'chemical_grade', 'chopping_grade'].includes(attr.code))
      ? [part('grade', String(item.grade))] : []),
  ].filter(({ text }, index, all) => text && all.findIndex(entry => entry.text === text) === index);
}

export function itemSpecificationText(item, options) {
  return itemSpecification(item, options).map(part => part.text).join(', ');
}

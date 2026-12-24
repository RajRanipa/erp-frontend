'use client';

import { useEffect, useMemo, useState } from 'react';
import { axiosInstance, getApiErrorMessage } from '@/lib/axiosInstance';
import { formatInventoryQuantity } from '@/utils/inventoryDisplay';
import { formatDisplayName } from '@/utils/displayName.mjs';
import { formatDate } from '@/utils/date.mjs';
import AdaptiveSelectInput from './AdaptiveSelectInput';

const EMPTY_ITEMS = [];
const idOf = item => String(item?._id ?? item?.value ?? '');
const CAPABILITIES = ['inventory', 'purchasable', 'manufacturable', 'consumable', 'sellable'];
const GRADE_CODES = ['classification_temperature', 'chemical_grade', 'grade', 'chopping_grade'];
const BAG_DIMENSION_CODES = ['bag_width_in', 'bag_length_in'];
const DIMENSION_CODES = ['length', 'width', 'thickness'];
const RATING_CODES = ['classification_temperature', 'density'];
const SPECIFICATION_CODES = new Set([...GRADE_CODES, ...DIMENSION_CODES, ...BAG_DIMENSION_CODES, 'density', 'particle_size']);
const displayAttribute = attribute => attribute?.valueDate
  ? formatDate(attribute.valueDate, '')
  : attribute?.displayValue || attribute?.normalizedValue || attribute?.valueString || (attribute?.valueNumber ?? '');
const itemUnit = item => item.baseUom || item.UOM || item.uom;

function attributeText(attribute, fallbackUnit) {
  const value = String(displayAttribute(attribute)).trim();
  const unit = fallbackUnit || attribute?.unit;
  return value && unit && !value.toLowerCase().endsWith(unit.toLowerCase()) ? `${value} ${unit}` : value;
}

function dimensionText(byCode, familyCode) {
  let codes = DIMENSION_CODES;
  if (BAG_DIMENSION_CODES.some(code => byCode.has(code))) codes = BAG_DIMENSION_CODES;
  else if (familyCode === 'BOX' || familyCode === 'WOVEN_BAG') codes = ['width', 'length', 'thickness'];
  const dimensions = codes.map(code => byCode.get(code))
    .filter(attribute => displayAttribute(attribute) !== '')
    .map(attribute => {
      // Catalog rows contain only the formatted measurement, e.g. "7300 mm".
      const text = String(displayAttribute(attribute)).trim();
      const measurement = text.match(/^(\d+(?:\.\d+)?)\s*([^\d\s].*)?$/);
      if (!measurement) return { value: text, unit: '' };
      const defaultUnit = BAG_DIMENSION_CODES.includes(attribute.code) ? 'in' : 'mm';
      return { value: measurement[1], unit: measurement[2] || attribute.unit || defaultUnit };
    });
  if (!dimensions.length) return '';
  const unit = dimensions[0].unit;
  if (dimensions.every(part => part.unit === unit)) {
    return [dimensions.map(part => part.value).join(' × '), unit].filter(Boolean).join(' ');
  }
  return dimensions.map(part => [part.value, part.unit].filter(Boolean).join(' ')).join(' × ');
}

export function catalogSpecificationLines(item) {
  const attributes = item.attributes || [];
  const byCode = new Map(attributes.map(attribute => [attribute.code, attribute]));
  const details = [
    ...RATING_CODES.map(code => byCode.get(code)),
    ...attributes.filter(({ code }) => !DIMENSION_CODES.includes(code) && !BAG_DIMENSION_CODES.includes(code) && !RATING_CODES.includes(code)),
  ].filter(Boolean).map(attribute => {
    const value = String(displayAttribute(attribute)).trim();
    return formatDate(value, value);
  }).filter(Boolean).join(' · ');
  return [details, dimensionText(byCode, item.familyId?.code)].filter(Boolean);
}

export function itemPickerOption(item) {
  const attributes = Array.isArray(item.attributes) ? item.attributes : [];
  const byCode = new Map(attributes.map(attribute => [attribute.code, attribute]));
  const grades = GRADE_CODES.map(code => attributeText(byCode.get(code), code === 'classification_temperature' ? '°C' : undefined)).filter(Boolean);
  if (!grades.length && item.grade) grades.push(String(item.grade));
  const size = dimensionText(byCode, item.familyId?.code);
  const specifications = [...new Set([
    ...grades,
    attributeText(byCode.get('particle_size')),
    size,
    attributeText(byCode.get('density'), 'kg/m³'),
    ...attributes.filter(attribute => !SPECIFICATION_CODES.has(attribute.code)).map(attribute => attributeText(attribute)).slice(0, 4),
  ].filter(Boolean))];
  const family = item.familyId?.name || item.familyName || item.itemClassId?.name || item.categoryKey;
  const label = formatDisplayName(item.name) || item.label || item.sku || 'Unnamed item';
  const meta = [item.sku, family, itemUnit(item)].filter(Boolean).join(' · ');
  const packing = Array.isArray(item.packingLabels) ? item.packingLabels.join(' · ') || 'No available stock' : '';
  return {
    value: idOf(item), label, item, specifications, meta, packing,
    searchText: [label, item.familyId?.code, item.itemClassId?.code, meta, ...specifications, ...attributes.map(displayAttribute)].filter(Boolean).join(' '),
  };
}

export function ItemStockAvailability({ item }) {
  const stock = item.packingStock;
  const unit = itemUnit(item) || 'unit';
  function quantity(value) {
    const uom = Number(value) === 1 ? unit : ({ roll: 'rolls', unit: 'units', box: 'boxes' })[unit] || unit;
    return `${formatInventoryQuantity(value)} ${uom} available`;
  }
  if (!Array.isArray(stock) || !Number.isFinite(item.available)) return null;
  return <div className="text-sm text-secondary-text">
    <span className="font-semibold text-primary-text">{quantity(item.available)}</span>
    {stock.filter(row => row.available > 0 || ![row.key, row.packing].some(value => value?.trim().toLowerCase() === 'unpacked'))
      .map(row => <div key={row.key}>{row.packing}: {quantity(row.available)}</div>)}
  </div>;
}

function SpecificationLine({ specifications, className = '' }) {
  if (!specifications.length) return null;
  return (
    <div className={`break-words text-sm text-secondary-text ${className}`}>{specifications.join(' · ')}</div>
  );
}

export function ItemSpecifications({ item, className, dimensionsFirst = false }) {
  if (!item) return null;
  if (dimensionsFirst) {
    const [first, second] = catalogSpecificationLines(item);
    return <div className={className}>
      {first || '—'}
      {second && <SpecificationLine specifications={[second]} />}
    </div>;
  }
  return <SpecificationLine specifications={itemPickerOption(item).specifications} className={className} />;
}

export function ItemPickerOption({ option, label = option.label, children }) {
  const { item, specifications, meta, packing } = option;
  return (
    <div>
      <div>{label}</div>
      <SpecificationLine specifications={specifications} />
      {meta && <div className="break-words text-xs text-secondary-text">{meta}</div>}
      {Array.isArray(item.packingStock) ? <ItemStockAvailability item={item} />
        : packing && <div className="text-sm text-secondary-text">Available packing: {packing}</div>}
      {children}
    </div>
  );
}

const renderItem = option => <ItemPickerOption option={option} />;

/**
 * Remote Item Master search is the default. Narrow it with a capability,
 * `familyCode`, `itemClassCode` (e.g. PURCHASED_MATERIAL or FINISHED_GOOD),
 * or `serialTracked`. Supply `selectedItem` for a prefilled value.
 * Pass `items` for a fixed list, or `searchItems(params, signal)` when the
 * workflow has its own permission-scoped lookup (like purchasing).
 */
export default function ItemSelectInput({
  filters = {}, items, searchItems, value, selectedItem, onItemChange, onChange,
  excludedItemIds = EMPTY_ITEMS,
  placeholder = 'Search name, SKU or specification',
  showSelectedSpecifications = true,
  ...props
}) {
  const local = Array.isArray(items);
  const [query, setQuery] = useState(null);
  const [selection, setSelection] = useState(null);
  const [result, setResult] = useState({ key: null, items: EMPTY_ITEMS, error: '' });
  const params = { status: 'active', limit: 35 };
  for (const key of CAPABILITIES) {
    if (typeof filters[key] === 'boolean') params[key] = String(filters[key]);
  }
  for (const key of ['familyId', 'familyCode', 'itemClassId', 'itemClassCode', 'status', 'brandType']) {
    if (filters[key]) params[key] = filters[key];
  }
  if (filters.serialTracked) params.serialTracked = 'true';
  if (query) Object.assign(params, { search: query, searchMode: 'picker' });
  const requestKey = query === null || local ? null : JSON.stringify(params);
  const selectedId = String(value ?? '');
  const searching = requestKey !== null && result.key !== requestKey;

  useEffect(() => {
    if (!requestKey) return;
    const controller = new AbortController();
    const timeout = setTimeout(async () => {
      try {
        const params = JSON.parse(requestKey);
        const { data } = searchItems
          ? await searchItems(params, controller.signal)
          : await axiosInstance.get('/api/item-master/items', {
            params: { ...params, view: 'picker' }, signal: controller.signal,
          });
        if (!controller.signal.aborted) setResult({ key: requestKey, items: Array.isArray(data) ? data : EMPTY_ITEMS, error: '' });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ key: requestKey, items: EMPTY_ITEMS, error: getApiErrorMessage(error, 'Unable to search items') });
      }
    }, JSON.parse(requestKey).search ? 250 : 0);
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [requestKey, searchItems]);

  const matches = local ? items : result.key === requestKey ? result.items : EMPTY_ITEMS;
  const options = useMemo(() => {
    const excluded = new Set(excludedItemIds.map(String));
    const optionsById = new Map(matches.filter(item => idOf(item) && !excluded.has(idOf(item))).map(item => [idOf(item), itemPickerOption(item)]));
    const stored = [selectedItem, selection].find(item => item && selectedId && idOf(item) === selectedId);
    if (stored && !optionsById.has(selectedId)) {
      optionsById.set(selectedId, { ...itemPickerOption(stored), selectedOnly: !local });
    }
    return [...optionsById.values()];
  }, [matches, selectedId, selectedItem, selection, local, excludedItemIds]);

  const selected = options.find(option => option.value === selectedId);
  const searchError = !local && requestKey === result.key && result.error;
  const selectedDetails = showSelectedSpecifications && selected?.specifications.length
    ? <SpecificationLine specifications={selected.specifications} /> : null;

  return <AdaptiveSelectInput
    {...props} force explicitSelection value={value} placeholder={placeholder}
    options={options} renderOption={renderItem} remoteSearch={!local} searching={searching}
    description={selectedDetails || props.description}
    emptyMessage={searchError ? <span className="text-error">{searchError}</span> : 'No matching items'}
    onSearch={local ? undefined : text => setQuery(text.trim().slice(0, 150))}
    onChange={event => {
      const item = options.find(option => option.value === event.target.value)?.item || null;
      setSelection(item);
      onItemChange?.(item);
      onChange?.(event);
    }}
  />;
}

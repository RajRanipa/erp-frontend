'use client';

import { useEffect, useMemo, useState } from 'react';
import { axiosInstance, getApiErrorMessage } from '@/lib/axiosInstance';
import { formatInventoryQuantity } from '@/utils/inventoryDisplay';
import { formatDisplayName } from '@/utils/displayName.mjs';
import AdaptiveSelectInput from './AdaptiveSelectInput';

const EMPTY_ITEMS = [];
const idOf = item => String(item?._id ?? item?.value ?? '');
const CAPABILITIES = ['inventory', 'purchasable', 'manufacturable', 'consumable', 'sellable'];

function attributeText(attribute, unit) {
  if (!attribute) return '';
  const value = attribute.displayValue || attribute.normalizedValue || '';
  const raw = String(attribute.normalizedValue ?? '');
  if (!value) return '';
  return unit && (String(value) === raw || Number.isFinite(Number(value)))
    ? `${value} ${unit}` : value;
}

function itemOption(item) {
  const attributes = Array.isArray(item.attributes) ? item.attributes : [];
  const byCode = new Map(attributes.map(attribute => [attribute.code, attribute]));
  const weightAndSizeCodes = ['length', 'width', 'thickness'];
  const dimensions = weightAndSizeCodes.map(code => byCode.get(code));
  const display = attribute => attribute?.displayValue ?? attribute?.normalizedValue ?? '';
  const hasSize = dimensions.every(attribute => attribute?.normalizedValue != null && attribute.normalizedValue !== '');
  const temperature = attributeText(byCode.get('classification_temperature'), '°C');
  const density = attributeText(byCode.get('density'), 'kg/m³');
  const size = hasSize ? `${dimensions.map(row => row.normalizedValue).join(' × ')} ${dimensions[0].unit || dimensions[2].unit || 'mm'}` : '';
  const other = attributes.filter(attribute => !['classification_temperature', 'density', ...(hasSize ? weightAndSizeCodes : [])].includes(attribute.code))
    .map(display).filter(Boolean);
  const family = item.familyId?.name || item.itemClassId?.name || item.categoryKey;
  const label = formatDisplayName(item.name) || item.label || item.sku || 'Unnamed item';
  const meta = [item.sku, family, item.grade, item.baseUom || item.UOM].filter(Boolean).join(' · ');
  const packing = Array.isArray(item.packingLabels) ? item.packingLabels.join(' · ') || 'No available stock' : '';
  return {
    value: idOf(item), label, item, temperature, density, size, other, meta, packing,
    searchText: [label, item.sku, item.familyId?.code, item.itemClassId?.code, meta, ...attributes.map(display), size].filter(Boolean).join(' '),
  };
}

export function ItemStockAvailability({ item }) {
  const stock = item.packingStock;
  const unit = item.baseUom || 'unit';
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

function SpecificationLine({ temperature, density, size, other = [], className = '' }) {
  if (!temperature && !density && !size && other.length === 0) return null;
  return (
    <div className={`flex flex-wrap items-baseline gap-x-2 text-sm text-secondary-text ${className}`}>
      {temperature ? <span className="whitespace-nowrap text-blue-500 dark:text-blue-400">{temperature}</span> : null}
      {density ? <span className="whitespace-nowrap">{density}</span> : null}
      {size ? <span>{size}</span> : null}
      {other.slice(0, 4).map((detail, index) => <span key={index}>{detail}</span>)}
    </div>
  );
}

export function ItemSpecifications({ item, className }) {
  if (!item) return null;
  const { temperature, density, size } = itemOption(item);
  return <SpecificationLine temperature={temperature} density={density} size={size} className={className} />;
}

const renderItem = ({ label, item, temperature, density, size, other, meta, packing }) => (
  <div>
    <div>{label}</div>
    <SpecificationLine temperature={temperature} density={density} size={size} other={other} />
    {Array.isArray(item.packingStock) ? <ItemStockAvailability item={item} /> : <>
      {packing && <div className="text-sm text-secondary-text">Available packing: {packing}</div>}
      {meta && <div className="text-xs text-secondary-text">{meta}</div>}
    </>}
  </div>
);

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
  for (const key of ['familyId', 'familyCode', 'itemClassId', 'itemClassCode', 'status']) {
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
    const optionsById = new Map(matches.filter(item => idOf(item) && !excluded.has(idOf(item))).map(item => [idOf(item), itemOption(item)]));
    const stored = [selectedItem, selection].find(item => item && selectedId && idOf(item) === selectedId);
    if (stored && !optionsById.has(selectedId)) {
      optionsById.set(selectedId, { ...itemOption(stored), selectedOnly: !local });
    }
    return [...optionsById.values()];
  }, [matches, selectedId, selectedItem, selection, local, excludedItemIds]);

  const selected = options.find(option => option.value === selectedId);
  const searchError = !local && requestKey === result.key && result.error;
  const selectedDetails = showSelectedSpecifications && selected
    && (selected.temperature || selected.density || selected.size)
    ? <SpecificationLine temperature={selected.temperature} density={selected.density} size={selected.size} /> : null;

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

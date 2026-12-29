'use client';

import { useEffect, useMemo, useState } from 'react';
import { axiosInstance, getApiErrorMessage } from '@/lib/axiosInstance';
import { formatDisplayName } from '@/utils/displayName.mjs';
import { displayAttribute, itemSpecification } from '@/utils/itemSpecifications.mjs';
import ItemSpecifications, { SpecificationLine } from '@/Components/Items/ItemSpecifications';
import AdaptiveSelectInput from './AdaptiveSelectInput';

export { ItemSpecifications };

const EMPTY_ITEMS = [];
const idOf = item => String(item?._id ?? item?.value ?? '');
const CAPABILITIES = ['inventory', 'purchasable', 'manufacturable', 'consumable', 'sellable'];
const itemUnit = item => item.baseUom || item.UOM || item.uom;

export function catalogSpecificationLines(item) {
  return itemSpecification(item).map(part => part.text);
}

export function itemPickerOption(item) {
  const attributes = Array.isArray(item.attributes) ? item.attributes : [];
  const specifications = itemSpecification(item, { showMissing: true });
  const family = item.familyId?.name || item.familyName || item.itemClassId?.name || item.categoryKey;
  const label = formatDisplayName(item.name) || item.label || item.sku || 'Unnamed item';
  const meta = [item.sku, family, itemUnit(item)].filter(Boolean).join(' · ');
  return {
    value: idOf(item), label, item, specifications, meta,
    searchText: [label, item.familyId?.code, item.itemClassId?.code, meta, ...specifications.map(part => part.text), ...attributes.map(displayAttribute)].filter(Boolean).join(' '),
  };
}

export function ItemPickerOption({ option, label = option.label, children }) {
  const { specifications, meta } = option;
  return (
    <div>
      <div>{label}</div>
      <SpecificationLine specifications={specifications} />
      {meta && <div className="break-words text-xs text-secondary-text">{meta}</div>}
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

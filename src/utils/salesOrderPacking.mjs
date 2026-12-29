export function packingChoices(item) {
  return (Array.isArray(item?.packingOptions) ? item.packingOptions : [])
    .filter(row => row?._id && Number.isSafeInteger(row.revision) && row.revision > 0)
    .sort((left, right) => Number(right.isDefault === true) - Number(left.isDefault === true));
}

const id = value => String(value ?? '');

export function findPackingChoice(item, optionId) {
  if (!optionId) return null;
  return packingChoices(item).find(row => id(row._id) === id(optionId)) || null;
}

export function usedPackingChoiceIds(lines, itemId, currentRow) {
  return new Set(lines.filter(row => row.key !== currentRow && row.itemId === itemId && row.packingOptionId)
    .map(row => id(row.packingOptionId)));
}

export function defaultPackingId(item, used = new Set()) {
  // An old baseOnly option identifies the type, not a currently verified BOM.
  const choice = packingChoices(item).find(row => row.isDefault === true);
  return choice && !used.has(id(choice._id)) ? id(choice._id) : '';
}

export function orderLineKey(itemId, packingOptionId) {
  return JSON.stringify([itemId, packingOptionId || null]);
}

export function salesLinePayload({ item, itemId, quantity, packingOptionId }) {
  const option = findPackingChoice(item, packingOptionId);
  return { itemId, quantity: Number(quantity), ...(option && {
    packingOptionId: id(option._id), packingOptionRevision: option.revision,
  }) };
}

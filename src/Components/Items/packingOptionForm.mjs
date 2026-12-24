export function packingMaterial(option) {
  return option.packingItemId || option.outerItemId || null;
}

export function editPackingOption(option) {
  const material = packingMaterial(option);
  return {
    optionId: option._id,
    revision: option.revision,
    active: option.active,
    unitsPerPack: option.unitsPerPack,
    material: option.selectable && material?.status === 'active' ? material : null,
  };
}

export function preparePackingOption(editor, existing) {
  if (!editor) return { duplicate: false, payload: null };
  const unitsPerPack = Number(editor.unitsPerPack);
  if (editor.material?.status !== 'active') return { duplicate: false, payload: null };
  const packingItemId = editor.material?._id;
  const duplicate = existing.some(row => row._id !== editor.optionId && row.unitsPerPack === unitsPerPack
    && packingMaterial(row)?._id === packingItemId);
  if (!packingItemId || duplicate || !Number.isSafeInteger(unitsPerPack) || unitsPerPack <= 0) {
    return { duplicate, payload: null };
  }

  return {
    duplicate,
    payload: {
      ...(editor.optionId && { optionId: editor.optionId }),
      packingItemId,
      unitsPerPack,
      expectedRevision: editor.revision,
      active: true,
    },
  };
}

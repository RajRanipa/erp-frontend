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
    hmiPackingType: option.hmiPackingType ?? null,
    material: option.selectable && material?.status === 'active' ? material : null,
  };
}

function hmiMappingError(type, material, unitsPerPack, existing, optionId) {
  if (!type) return 'Choose an HMI packing type from the list.';
  if (unitsPerPack > 32767) return 'An HMI pack can contain at most 32,767 units.';
  const brand = material.attributes?.find(attribute => attribute.code === 'brand_type')?.normalizedValue;
  if (material.familyId?.code !== type.family || brand !== type.brand) {
    return `Select a ${type.label} material for HMI type ${type.value}.`;
  }
  if (material.baseUom !== 'nos' || !material.capabilities?.inventory || !material.capabilities?.consumable) {
    return 'The HMI requires a consumable inventory material measured in nos.';
  }
  const conflict = existing.find(row => row._id !== optionId && row.active
    && row.hmiPackingType === type.value && row.unitsPerPack === unitsPerPack);
  if (conflict) return `HMI type ${type.value} at this capacity already uses ${packingMaterial(conflict)?.sku || conflict.label}. Edit that option to change its material.`;
  return '';
}

export function preparePackingOption(editor, existing, hmiPackingTypes = []) {
  if (!editor) return { duplicate: false, payload: null };
  const unitsPerPack = Number(editor.unitsPerPack);
  if (editor.material?.status !== 'active') return { duplicate: false, payload: null };
  const packingItemId = editor.material?._id;
  const duplicate = existing.some(row => row._id !== editor.optionId && row.unitsPerPack === unitsPerPack
    && packingMaterial(row)?._id === packingItemId);
  if (!packingItemId || duplicate || !Number.isSafeInteger(unitsPerPack) || unitsPerPack <= 0) {
    return { duplicate, payload: null };
  }

  const hmiPackingType = editor.hmiPackingType ?? null;
  if (hmiPackingType !== null) {
    const type = hmiPackingTypes.find(type => type.value === hmiPackingType);
    const mappingError = hmiMappingError(type, editor.material, unitsPerPack, existing, editor.optionId);
    if (mappingError) return { duplicate, mappingError, payload: null };
  }

  return {
    duplicate,
    payload: {
      ...(editor.optionId && { optionId: editor.optionId }),
      packingItemId,
      unitsPerPack,
      hmiPackingType,
      expectedRevision: editor.revision,
      active: true,
    },
  };
}

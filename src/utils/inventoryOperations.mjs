// These permissions open the Operations page. Each tab still requires its own grant.
export const operationsPermissions = ['inventory:read', 'gateway:read'];

export function inventoryOperations(can, requestedTab) {
  const inventory = can('inventory:read');
  const recovery = can('gateway:read');
  const tabs = [
    inventory && can('inventory:receipt') && ['MANUAL_PRODUCTION', 'Manual Production Receipt'],
    recovery && ['GATEWAY_RECOVERY', 'Gateway Recovery'],
    inventory && can('inventory:adjust') && ['OPENING_ADJUSTMENT', 'Opening Stock / Adjustment'],
    inventory && can('inventory:repack') && ['PACK', 'Packing'],
    inventory && can('inventory:issue') && ['ISSUE', 'Issue / Sell'],
    inventory && can('inventory:transfer') && ['TRANSFER', 'Transfer'],
  ].filter(Boolean);
  // Resolve the tab before starting any requests, including when permissions change.
  const tab = tabs.some(([key]) => key === requestedTab) ? requestedTab : tabs[0]?.[0];
  return {
    tabs,
    tab,
    canReplayGateway: recovery && can('gateway:replay'),
    needsWarehouses: Boolean(tab) && tab !== 'GATEWAY_RECOVERY',
    needsStock: tab === 'PACK' || tab === 'ISSUE',
    needsCampaigns: tab === 'MANUAL_PRODUCTION',
    needsRecovery: tab === 'GATEWAY_RECOVERY',
  };
}

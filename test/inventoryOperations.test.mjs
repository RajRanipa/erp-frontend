import assert from 'node:assert/strict';
import test from 'node:test';
import { inventoryOperations, operationsPermissions } from '../src/utils/inventoryOperations.mjs';
import { defaultLoginRoute } from '../src/utils/loginDestination.mjs';

const grants = (...keys) => key => keys.includes(key) || keys.includes(`${key.split(':')[0]}:full`);

test('a gateway reader lands on recovery without stock, warehouse or manual receipt requests', () => {
  const can = grants('gateway:read');
  assert.equal(operationsPermissions.some(can), true);
  assert.equal(defaultLoginRoute({ permissions: ['gateway:read'] }), '/inventory/operations');
  for (const requestedTab of [null, 'MANUAL_PRODUCTION', 'PACK', 'ISSUE']) {
    const access = inventoryOperations(can, requestedTab);
    assert.deepEqual(access.tabs.map(([key]) => key), ['GATEWAY_RECOVERY']);
    assert.equal(access.tab, 'GATEWAY_RECOVERY');
    assert.equal(access.needsRecovery, true);
    assert.equal(access.needsStock, false);
    assert.equal(access.needsWarehouses, false);
    assert.equal(access.needsCampaigns, false);
    assert.equal(access.canReplayGateway, false);
  }
});

test('replay requires both grants, including after a reader loses access', () => {
  const access = inventoryOperations(grants('gateway:read', 'gateway:replay'));
  assert.equal(access.canReplayGateway, true);
  assert.equal(access.needsCampaigns, false);
  assert.equal(access.needsWarehouses, false);
  const can = grants('gateway:replay');
  assert.equal(operationsPermissions.some(can), false);
  const revoked = inventoryOperations(can, 'GATEWAY_RECOVERY');
  assert.equal(revoked.needsRecovery, false);
  assert.equal(revoked.canReplayGateway, false);
  assert.equal(revoked.tabs.length, 0);
});

test('manual receipts and legacy inventory grants do not expose gateway records', () => {
  for (const can of [grants('inventory:read', 'inventory:receipt'), grants('inventory:full'),
    grants('inventory:full', 'gateway:replay')]) {
    const access = inventoryOperations(can, 'GATEWAY_RECOVERY');
    assert.equal(access.tab, 'MANUAL_PRODUCTION');
    assert.equal(access.needsCampaigns, true);
    assert.equal(access.needsWarehouses, true);
    assert.equal(access.needsRecovery, false);
    assert.equal(access.canReplayGateway, false);
  }
});

test('owner access and existing inventory and sales workflows are preserved', () => {
  const owner = inventoryOperations(() => true, 'GATEWAY_RECOVERY');
  assert.equal(owner.canReplayGateway, true);
  assert.equal(owner.needsCampaigns, false);
  assert.equal(owner.needsRecovery, true);
  assert.equal(owner.tabs.length, 6);
  const pack = inventoryOperations(grants('inventory:full', 'gateway:read'), 'PACK');
  assert.equal(pack.needsStock, true);
  assert.equal(pack.needsWarehouses, true);
  assert.equal(pack.needsRecovery, false);
  assert.equal(defaultLoginRoute({ isOwner: true, permissions: ['gateway:read'] }), '/dashboard');
  assert.equal(defaultLoginRoute({ permissions: ['salesorders:submit', 'gateway:read'] }), '/sales-orders');
});

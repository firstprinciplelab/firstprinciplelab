'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import TenantIncidentBoard from '../app/Http/Live/TenantIncidentBoard.js';

test('tenant component derives persistence and room namespace from server context', async () => {
  const a = new TenantIncidentBoard({ tenantId: 'tenant-a' });
  await a.mount();
  const b = new TenantIncidentBoard({ tenantId: 'tenant-b' });
  await b.mount();
  assert.equal(a.state.tenantId, 'tenant-a');
  assert.equal(a.getBroadcastRoom(), 'tenant.tenant-a.incidents');
  assert.equal(b.getBroadcastRoom(), 'tenant.tenant-b.incidents');
  assert.notEqual(a._persistBaseKey(), b._persistBaseKey());
  assert.match(a._persistBaseKey(), /tenant\.tenant-a\.incidents/);
});

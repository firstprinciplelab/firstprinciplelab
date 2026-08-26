'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MemoryIncidentStore,
  MemoryQuarantineStore,
  SecurityCapabilityRegistry,
  SecurityIncidentCoordinator,
  SecurityQuarantineRegistry,
} from '../../src/security/index.js';
import { FaultCapability } from '../../src/security/testing/index.js';

test('incident containment coordinates capabilities and quarantine idempotently', async () => {
  const capabilities = new SecurityCapabilityRegistry();
  capabilities.register(new FaultCapability({ id: 'session' }));
  capabilities.register(new FaultCapability({ id: 'jwt' }));
  const quarantine = new SecurityQuarantineRegistry({ store: new MemoryQuarantineStore(), fingerprintKey: 'test-key' });
  const incidents = new SecurityIncidentCoordinator({ store: new MemoryIncidentStore(), capabilities, quarantine });
  const created = await incidents.create({ title: 'Compromised account', code: 'ACCOUNT_COMPROMISE', severity: 'critical', scope: { subject: { id: 'u1' }, network: { ip: '203.0.113.7' } } });
  const contained = await incidents.contain(created.id);
  assert.equal(contained.status, 'contained');
  assert.ok(contained.actions.length >= 2);
  assert.ok((await quarantine.list()).length >= 1);
  assert.equal((await incidents.contain(created.id)).version, contained.version);
  await incidents.close();
  await quarantine.close();
  await capabilities.close();
});

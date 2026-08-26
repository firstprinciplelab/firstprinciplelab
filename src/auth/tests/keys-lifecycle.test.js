'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthKeyCoordinator } from '../index.js';
import { createTestAuth } from './helpers/create-auth.js';

test('purpose-separated key rotation keeps previous material verification-only', async () => {
  const keys = new AuthKeyCoordinator({
    masterKey: '0123456789abcdef0123456789abcdef',
    primaryId: 'master-v1',
    keys: [{ id: 'auth-token-v1', purpose: 'personal-access-token', material: '1234567890abcdef1234567890abcdef', primary: true, createdAt: new Date(), activatesAt: new Date() }],
  });
  try {
    const before = await keys.resolve('personal-access-token');
    const rotated = await keys.rotate('personal-access-token', { id: 'auth-token-v2', material: 'abcdef0123456789abcdef0123456789' });
    assert.equal(rotated.id, 'auth-token-v2');
    assert.equal((await keys.resolve('personal-access-token')).id, 'auth-token-v2');
    const verification = await keys.verificationKeys('personal-access-token');
    const old = verification.find((entry) => entry.id === before.id);
    assert.equal(old.verifyOnly, true);
    assert.equal(old.primary, false);
  } finally { await keys.close(); }
});

test('tenant manager teardown never closes root-owned shared services', async () => {
  const metrics = { closed: 0, inc() {}, observe() {}, snapshot(){return{};}, close(){this.closed++;} };
  const audit = { closed: 0, record: async()=>{}, attempting: async()=>{}, loginFailed:async()=>{}, snapshot(){return{};}, health(){return{ok:true};}, async close(){this.closed++;} };
  const { auth } = createTestAuth({ deps: { metrics, audit }, config: { tenancy: { enabled: true, maxManagers: 4 } } });
  try {
    const tenant = auth.forTenant('tenant-a');
    await tenant.close();
    assert.equal(metrics.closed, 0);
    assert.equal(audit.closed, 0);
  } finally { await auth.close(); }
  assert.equal(metrics.closed, 0, 'externally supplied root metrics are not owned');
  assert.equal(audit.closed, 0, 'externally supplied root audit is not owned');
});

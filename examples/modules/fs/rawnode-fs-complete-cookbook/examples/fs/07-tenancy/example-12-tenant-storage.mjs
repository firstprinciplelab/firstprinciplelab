import assert from 'node:assert/strict';
import { bootFilesystemApplication } from '#cookbook/framework-app.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const runtime = await bootFilesystemApplication({
    default: 'private', audit: { enabled: false }, health: { heartbeatMs: 0 },
    tenancy: { enabled: true, prefix: 'tenants', pathStrategy: 'hashed' },
    policies: {
      defaultEffect: 'deny',
      roles: { admin: { allow: [{ actions: ['*'], resources: ['*'] }] } },
      rules: [{ effect: 'allow', actions: ['read', 'write', 'list'], resources: ['local://private/tenants/*'], when: ({ auth, attrs }) => auth.tenantId === attrs.tenantId }],
    },
    mounts: { private: { driver: 'memory', scheme: 'local', visibility: 'private' } },
  });
  try {
    const one = runtime.app.storage().forTenant('Acme / West', { strategy: 'hashed' }).disk('private');
    const two = runtime.app.storage().forTenant('Acme---West', { strategy: 'hashed' }).disk('private');
    assert.notEqual(one.prefix, two.prefix);
    await one.put('same.txt', 'tenant-one', { authContext: { tenantId: 't1' } }, { tenantId: 't1' });
    await two.put('same.txt', 'tenant-two', { authContext: { tenantId: 't2' } }, { tenantId: 't2' });
    assert.equal(await one.getText('same.txt', { maxBytes: 32, authContext: { tenantId: 't1' } }, { tenantId: 't1' }), 'tenant-one');
    assert.equal(await two.getText('same.txt', { maxBytes: 32, authContext: { tenantId: 't2' } }, { tenantId: 't2' }), 'tenant-two');
    const meta = await one.getMetadata('same.txt', { authContext: { tenantId: 't1' } }, { tenantId: 't1' });
    assert.equal(meta.tenantId, 't1');
    await assert.rejects(one.getText('same.txt', { maxBytes: 32, authContext: { tenantId: 't2' } }, { tenantId: 't1' }), (error) => error.code === 'RNFS_FORBIDDEN');
    return { ok: true, tenantOnePrefix: one.prefix, tenantTwoPrefix: two.prefix, collisionProtected: true };
  } finally { await runtime.close(); }
}

await runMain(import.meta.url, run);

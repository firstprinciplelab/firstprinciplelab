import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({
    audit: { enabled: false },
    policies: {
      defaultEffect: 'deny',
      roles: {
        admin: { deny: [{ actions: ['delete'], resources: ['memory://memory/protected/*'] }], allow: [{ actions: ['*'], resources: ['*'] }] },
      },
      rules: [
        { effect: 'allow', actions: ['read'], resources: ['memory://memory/public/*'] },
        { effect: 'allow', actions: ['write'], resources: ['memory://memory/*'], when: ({ auth }) => Boolean(auth.userId) },
        { effect: 'allow', actions: ['delete'], resources: ['memory://memory/*'], when: ({ auth, metadata }) => Boolean(auth.userId) && metadata?.ownerId === auth.userId },
      ],
    },
    mounts: { memory: { driver: 'memory', scheme: 'memory' } },
  });
  const admin = { authContext: { userId: 'admin-1', roles: ['admin'], tenantId: 't1' } };
  try {
    await fs.write('memory://memory/public/readme.txt', 'public', { ...admin, ownerId: 'owner-1' }, { tenantId: 't1' });
    await fs.setPermissions('memory://memory/public/readme.txt', { public: true, ownerId: 'owner-1' }, admin, { tenantId: 't1' });
    const acl = await fs.getPermissions('memory://memory/public/readme.txt', {}, {});
    assert.equal(acl.public, true);
    assert.equal((await fs.checkAccess('memory://memory/public/readme.txt', 'read', {})).allow, true);
    assert.equal((await fs.checkAccess('memory://memory/public/readme.txt', 'delete', { userId: 'owner-1' })).allow, true);
    assert.equal((await fs.checkAccess('memory://memory/public/readme.txt', 'delete', { userId: 'other' })).allow, false);
    assert.equal((await fs.checkAccess('memory://memory/unowned.txt', 'write', { userId: 'authenticated' })).allow, true);
    assert.equal((await fs.checkAccess('memory://memory/anything.txt', 'write', {})).allow, false);
    const deniedAdmin = await fs.checkAccess('memory://memory/protected/a.txt', 'delete', { roles: ['admin'], userId: 'admin-1' });
    assert.equal(deniedAdmin.allow, false);
    return { ok: true, acl, denyPrecedence: deniedAdmin.reason, applicationActions: ['read', 'write', 'delete'] };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);

'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { HashManager } from '../../index.js';

test('fluent password, digest, MAC, envelope, and tenant APIs compose immutably', async () => {
  const manager = new HashManager({ profile: 'testing', production: false });
  try {
    const scoped = manager.forTenant('acme').profile('testing').priority('high');
    const record = await scoped.make('secret');
    assert.equal(await scoped.check('secret', record), true);
    assert.equal((await scoped.verify('wrong', record)).ok, false);

    const digest = manager.digest({ b: 2, a: 1 }).using('sha256').as('hex').canonical('canonical-v2').run();
    assert.equal(typeof digest, 'string');
    const streamed = await manager.digest(Readable.from(['a', 'b', 'c'])).using('sha256').as('hex').stream();
    assert.equal(streamed, manager.sum('abc'));

    const signature = manager.mac('key', { a: 1 }).using('sha256').as('base64url').context('test').sign();
    assert.equal(manager.mac('key', { a: 1 }).using('sha256').as('base64url').context('test').verify(signature), true);

    const envelope = manager.signEnvelope({ id: 7 }, 'key', { expiresAt: Math.floor(Date.now() / 1000) + 60 });
    assert.equal(manager.verifyEnvelope(envelope, 'key'), true);
    assert.equal(manager.verifyEnvelope({ ...envelope, payload: { id: 8 } }, 'key'), false);
  } finally { await manager.dispose(); }
});

test('pepper rotation verifies old records and marks them for upgrade', async () => {
  const manager = new HashManager({
    profile: 'testing',
    production: false,
    keys: [{ id: 'old', secret: 'old-secret', primary: true }],
  });
  try {
    const oldRecord = await manager.make('secret');
    manager.rotatePepper({ id: 'new', secret: 'new-secret' }, { keep: 2 });
    const result = await manager.verify('secret', oldRecord);
    assert.equal(result.ok, true);
    assert.equal(result.needsRehash, true);
    assert.ok(result.reasons.includes('pepper_rotation'));
    const upgraded = await manager.verifyAndUpgrade('secret', oldRecord);
    assert.equal(upgraded.pepperKeyId, 'old');
    assert.match(upgraded.upgradedHash, /kid=new/);
  } finally { await manager.dispose(); }
});

test('AsyncLocalStorage context is inherited by operations', async () => {
  const manager = new HashManager({ profile: 'testing', production: false });
  try {
    let observed = null;
    manager.onHook('beforeHash', (_payload, context) => { observed = context; });
    await manager.runWithContext({ requestId: 'req-1', tenantId: 'acme' }, () => manager.make('secret'));
    assert.equal(observed.requestId, 'req-1');
    assert.equal(observed.tenantId, 'acme');
  } finally { await manager.dispose(); }
});

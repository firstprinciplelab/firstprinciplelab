'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { Hash, HashManager, HashAudit, PhcCodec } from '../../index.js';

test('HMAC and pepper APIs never mutate caller-owned secret buffers', async () => {
  const manager = new HashManager({ profile: 'testing', production: false });
  const key = Buffer.from('caller-owned-key');
  const pepper = Buffer.from('caller-owned-pepper');
  try {
    const keyBefore = Buffer.from(key);
    manager.hmacSign(key, 'payload');
    assert.deepEqual(key, keyBefore);

    const pepperBefore = Buffer.from(pepper);
    manager.setPepper(pepper, 'v1');
    assert.deepEqual(pepper, pepperBefore);
    const exposed = manager.getPepper();
    exposed.fill(0);
    assert.deepEqual(manager.getPepper(), pepperBefore);
  } finally { await manager.dispose(); }
});

test('strict PHC parser rejects duplicate, unknown, non-canonical, and oversized records', () => {
  const codec = new PhcCodec({ maxPhcBytes: 200 });
  assert.throws(() => codec.parse('$scrypt$ln=10,ln=11,r=8,p=1$ABEiM0RVZneImaq7zN3u_w$AAAAAAAAAAAAAAAAAAAAAA'), /Duplicate/);
  assert.throws(() => codec.parse('$scrypt$ln=10,r=8,p=1,x=1$ABEiM0RVZneImaq7zN3u_w$AAAAAAAAAAAAAAAAAAAAAA'), /Unknown/);
  assert.throws(() => codec.parse('$scrypt$ln=10,r=8,p=1$ABEiM0RVZneImaq7zN3u_w==$AAAAAAAAAAAAAAAAAAAAAA'), /base64url|canonical/i);
  assert.throws(() => codec.parse(`$scrypt$ln=10,r=8,p=1$${'A'.repeat(300)}$AAAAAAAAAAAAAAAAAAAAAA`), /maximum|Oversize/i);
});

test('stored KDF cost is bounded before expensive work begins', async () => {
  const manager = new HashManager({ profile: 'testing', production: false });
  try {
    const malicious = '$scrypt$ln=30,r=8,p=1$ABEiM0RVZneImaq7zN3u_w$AAAAAAAAAAAAAAAAAAAAAA';
    await assert.rejects(() => manager.verify('secret', malicious), /safe integer|between|memory|accepted/i);
  } finally { await manager.dispose(); }
});

test('password mismatch can never request a rehash', async () => {
  const manager = new HashManager({ profile: 'testing', production: false });
  try {
    const record = await manager.make('correct');
    const result = await manager.verify('wrong', record);
    assert.equal(result.ok, false);
    assert.equal(result.needsRehash, false);
  } finally { await manager.dispose(); }
});

test('testing profile is rejected in production', () => {
  assert.throws(() => new HashManager({ profile: 'testing', production: true }), /forbidden in production/i);
});

test('audit redaction is deep, case-insensitive, bounded, and secret-free', () => {
  const audit = new HashAudit({ enabled: false });
  const value = audit.redact({ user: { Password: 'secret', nested: { apiKey: 'key' } }, token: 'abc', safe: 'ok' });
  assert.equal(value.user.Password, '[redacted]');
  assert.equal(value.user.nested.apiKey, '[redacted]');
  assert.equal(value.token, '[redacted]');
  assert.equal(value.safe, 'ok');
});

test('close event is observable before listeners are removed', () => {
  const hash = new Hash();
  let closed = false;
  hash.on('close', () => { closed = true; });
  hash.close();
  assert.equal(closed, true);
});

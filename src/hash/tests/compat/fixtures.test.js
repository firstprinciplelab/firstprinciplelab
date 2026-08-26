'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import hash, { Hash, LegacyHash } from '../../index.js';

const SALT = Buffer.from('00112233445566778899aabbccddeeff', 'hex');
const OBJECT = { z: 1, a: { y: 2, x: Buffer.from([1, 2]) } };

const FIXTURES = Object.freeze({
  focusedNoPepper: '$scrypt$ln=10,r=8,p=1$ABEiM0RVZneImaq7zN3u_w$XDjpBYhHkogEWWF_Vk06-0FI3ttWtdQwGn_Y5Ncp4Qo',
  focusedPepper: '$scrypt$ln=10,r=8,p=1$ABEiM0RVZneImaq7zN3u_w$IlqZD6Rf1oAaWxQQTVnouYlJ0_a7rtTtE3s_pxrJoMI',
  corePepper: '$scrypt$ln=10,r=8,p=1$ABEiM0RVZneImaq7zN3u_w$uOaJWjEo4UhwUY-gkfJ4xCJkCWcywFOaU7IdsclQZZ0',
});

const PARAMS = { ln: 10, r: 8, p: 1, dkLen: 32, saltLen: 16 };

test('focused-v1 retains byte-for-byte password, canonical, digest, and HMAC outputs', async () => {
  const focused = new Hash({ profile: 'focused-v1' });
  try {
    const plain = await focused.passwordHash('Pässword', { algo: 'scrypt', params: PARAMS, salt: SALT });
    assert.equal(plain, FIXTURES.focusedNoPepper);
    focused.setPepper('pepper');
    const peppered = await focused.passwordHash('Pässword', { algo: 'scrypt', params: PARAMS, salt: SALT });
    assert.equal(peppered, FIXTURES.focusedPepper);
    assert.equal(focused.stableStringify(OBJECT), '{"a":{"x":{"type":"Buffer","data":[1,2]},"y":2},"z":1}');
    assert.equal(focused.sum(OBJECT, { algo: 'sha256', enc: 'hex' }), '4ea28af3d9f079ba3ec3f8f1d100732131e805ac54b69929a8db828aaf6e6953');
    assert.equal(focused.hmacSign('key', OBJECT, { algo: 'sha256', enc: 'hex' }), 'b7deab97d103d7ce9a8c6b2f7bb15eb03b5b36a5d3dcec6ab04532738d542adc');
  } finally { await focused.dispose(); }
});

test('functional core retains prefix-null pepper and core-v1 canonical encoding', async () => {
  hash.setPepper(null);
  try {
    assert.equal(await hash.password.hash('Pässword', { algo: 'scrypt', params: PARAMS, salt: SALT }), FIXTURES.focusedNoPepper);
    hash.setPepper('pepper');
    assert.equal(await hash.password.hash('Pässword', { algo: 'scrypt', params: PARAMS, salt: SALT }), FIXTURES.corePepper);
    assert.equal(hash.stableStringify(OBJECT), '{"a":{"x":{"$b64url":"AQI"},"y":2},"z":1}');
    assert.equal(hash.sum('abc', { algo: 'sha256', enc: 'hex' }), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    assert.equal(hash.hmac.sign('key', 'data', { algo: 'sha256', enc: 'hex' }), '5031fe3d989c6d1537a013fa6e739da23463fdaec3b70137d828e36ace221bd0');
  } finally { hash.setPepper(null); }
});

test('legacy app PHC surface retains app-v1 append pepper behavior', async () => {
  const app = new LegacyHash({
    policy: { default: 'scrypt', scrypt: PARAMS, pbkdf2: { iter: 100_000, dkLen: 32, digest: 'sha256', saltLen: 16 } },
    executionMode: 'native',
  });
  try {
    assert.equal(await app.passwordHash('Pässword', { algo: 'scrypt', params: PARAMS, salt: SALT }), FIXTURES.focusedNoPepper);
    app.setPepper('pepper');
    assert.equal(await app.passwordHash('Pässword', { algo: 'scrypt', params: PARAMS, salt: SALT }), FIXTURES.focusedPepper);
  } finally { await app.dispose(); }
});

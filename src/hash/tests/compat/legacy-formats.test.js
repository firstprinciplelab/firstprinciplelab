'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import { promisify } from 'node:util';
import { HashManager, LegacyHash } from '../../index.js';

const pbkdf2 = promisify(crypto.pbkdf2);
const scrypt = promisify(crypto.scrypt);

async function legacyPbkdf2(password) {
  const iter = 1000;
  const keyLen = 32;
  const digest = 'sha256';
  const saltText = '00112233445566778899aabbccddeeff';
  const hash = await pbkdf2(password, Buffer.from(saltText, 'utf8'), iter, keyLen, digest);
  return `${iter}:${keyLen}:${digest}:${saltText}:${hash.toString('hex')}`;
}

async function legacyScrypt(password) {
  const N = 1024;
  const r = 8;
  const p = 1;
  const keyLen = 32;
  const saltText = '00112233445566778899aabbccddeeff';
  const hash = await scrypt(password, Buffer.from(saltText, 'utf8'), keyLen, { N, r, p, maxmem: 64 * 1024 * 1024 });
  return `scrypt:${N}:${r}:${p}:${keyLen}:${saltText}:${hash.toString('hex')}`;
}

async function authScrypt(password) {
  const salt = Buffer.from('00112233445566778899aabbccddeeff', 'hex');
  const hash = await scrypt(password, salt, 64, { N: 16_384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt:${salt.toString('hex')}:${hash.toString('hex')}`;
}

test('enterprise verifier accepts every released legacy password format', async () => {
  const manager = new HashManager({ profile: 'testing', production: false });
  try {
    for (const record of [await legacyPbkdf2('secret'), await legacyScrypt('secret'), await authScrypt('secret')]) {
      const result = await manager.verify('secret', record);
      assert.equal(result.ok, true);
      assert.equal(result.needsRehash, true);
      assert.equal((await manager.verify('wrong', record)).ok, false);
    }
  } finally { await manager.dispose(); }
});

test('legacy class creates and verifies both colon-delimited formats through bounded execution', async () => {
  const legacy = new LegacyHash({
    passwordHash: {
      algorithm: 'pbkdf2',
      pbkdf2: { iterations: 1000, keylen: 32, digest: 'sha256' },
      scryptOptions: { N: 1024, r: 8, p: 1, keylen: 32 },
    },
    retry: { attempts: 1 },
    executionMode: 'worker',
  });
  try {
    const pbk = await legacy.createPasswordHash('secret');
    assert.equal(pbk.split(':').length, 5);
    assert.equal(await legacy.verifyPassword('secret', pbk), true);
    legacy.setAlgorithm('password', 'scrypt');
    const scr = await legacy.createPasswordHashAsync('secret');
    assert.equal(scr.split(':').length, 7);
    assert.equal(await legacy.verifyPasswordAsync('secret', scr), true);
  } finally { await legacy.dispose(); }
});

test('verifyAndUpgrade migrates a legacy record only after a successful check', async () => {
  const manager = new HashManager({ profile: 'testing', production: false });
  try {
    const record = await legacyPbkdf2('secret');
    const mismatch = await manager.verifyAndUpgrade('wrong', record);
    assert.equal(mismatch.ok, false);
    assert.equal('upgradedHash' in mismatch, false);
    const upgraded = await manager.verifyAndUpgrade('secret', record);
    assert.equal(upgraded.ok, true);
    assert.match(upgraded.upgradedHash, /^\$scrypt\$/);
    assert.equal((await manager.verify('secret', upgraded.upgradedHash)).ok, true);
  } finally { await manager.dispose(); }
});

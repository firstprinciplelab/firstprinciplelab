'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { Hash } from '../../src/support/Hash.js';
import { Jwt } from '../../src/support/Jwt.js';
import { Facade } from '../../src/support/Facade.js';

test('legacy Hash records remain compatible and malformed values fail safely', async () => {
  Hash.configure({ enabled: true, generate: 'legacy', malformedReturnsFalse: true });
  const record = await Hash.make('secret');
  assert.match(record, /^[0-9a-f]{32}:[0-9a-f]{128}$/);
  assert.equal(await Hash.check('secret', record), true);
  assert.equal(await Hash.check('wrong', record), false);
  assert.equal(await Hash.check('secret', 'malformed'), false);
  assert.equal(Hash.inspect(record).format, 'legacy');
});

test('legacy Jwt output verifies with constant-time signature comparison', () => {
  Jwt.configure({ enabled: true, malformedReturnsNull: true, validateHeader: true, validateClaims: false, maxTokenBytes: 128 * 1024, maxHeaderBytes: 16 * 1024, maxPayloadBytes: 96 * 1024, maxSignatureBytes: 16 * 1024, rejectFallbackSecret: false, fallbackSecret: true });
  Jwt.setSecret('test-secret-that-is-not-the-fallback');
  const token = Jwt.sign({ sub: 'user-1', role: 'admin' });
  assert.deepEqual(Jwt.verify(token), { sub: 'user-1', role: 'admin' });
  assert.equal(Jwt.verify(`${token.slice(0, -1)}x`), null);
  assert.equal(Jwt.verify('not-a-token'), null);
});

test('legacy Jwt can opt into claim validation without changing default verify shape', () => {
  Jwt.setSecret('test-secret-that-is-not-the-fallback');
  const token = Jwt.sign({ sub: 'user-1', exp: 100 });
  assert.equal(Jwt.verify(token, { validateClaims: true, clockTimestamp: 101 }), null);
  assert.deepEqual(Jwt.verify(token, { validateClaims: false }), { sub: 'user-1', exp: 100 });
});

test('legacy Hash and Jwt configuration and diagnostics remain application-local', async () => {
  const appA = { name: 'app-a' };
  const appB = { name: 'app-b' };
  const runtimeA = { app: appA, legacy: { hash: {}, jwt: {} }, metrics: { increment() {} }, recorder: { record() {} } };
  const runtimeB = { app: appB, legacy: { hash: {}, jwt: {} }, metrics: { increment() {} }, recorder: { record() {} } };

  Hash.configure({ diagnostics: true }, { app: appA });
  Hash.configure({ diagnostics: false }, { app: appB });
  Hash.setRuntime(runtimeA, { app: appA });
  Hash.setRuntime(runtimeB, { app: appB });
  Jwt.configure({ diagnostics: true, rejectFallbackSecret: false }, { app: appA });
  Jwt.configure({ diagnostics: true, rejectFallbackSecret: false }, { app: appB });
  Jwt.setSupportRuntime(runtimeA, { app: appA });
  Jwt.setSupportRuntime(runtimeB, { app: appB });
  Jwt.setSecret('application-a-secret-which-is-long-enough', { app: appA });
  Jwt.setSecret('application-b-secret-which-is-long-enough', { app: appB });

  try {
    const hashA = await Facade.runWithApplication(appA, () => Hash.make('secret-a'));
    assert.equal(await Facade.runWithApplication(appA, () => Hash.check('secret-a', hashA)), true);
    const hashB = await Facade.runWithApplication(appB, () => Hash.make('secret-b'));
    assert.equal(await Facade.runWithApplication(appB, () => Hash.check('secret-b', hashB)), true);
    assert.equal(runtimeA.legacy.hash['hash:legacy:make'], 1);
    assert.equal(runtimeA.legacy.hash['hash:legacy:verify'], 1);
    assert.deepEqual(runtimeB.legacy.hash, {});

    const tokenA = Facade.runWithApplication(appA, () => Jwt.sign({ sub: 'a' }));
    const tokenB = Facade.runWithApplication(appB, () => Jwt.sign({ sub: 'b' }));
    assert.equal(Facade.runWithApplication(appA, () => Jwt.verify(tokenA)).sub, 'a');
    assert.equal(Facade.runWithApplication(appB, () => Jwt.verify(tokenB)).sub, 'b');
    assert.equal(Facade.runWithApplication(appA, () => Jwt.verify(tokenB)), null);
    assert.equal(runtimeA.legacy.jwt.sign, 1);
    assert.equal(runtimeB.legacy.jwt.sign, 1);
  } finally {
    Hash.clearApplication(appA);
    Hash.clearApplication(appB);
    Jwt.clearApplication(appA);
    Jwt.clearApplication(appB);
  }
});

'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { JwtRuntime } from '../src/jwt/runtime/JwtRuntime.js';
import { KeyRing } from '../src/jwt/keys/KeyRing.js';
import { RevocationManager } from '../src/jwt/revocation/RevocationManager.js';
import { MemoryCache } from './helpers.js';


test('KeyRing signs with primary key and verifies retiring keys', async () => {
  const first = randomBytes(32);
  const second = randomBytes(32);
  const ring = new KeyRing([{ id: 'k1', material: first, algorithms: ['HS256'], status: 'primary' }]);
  const runtime = new JwtRuntime({ compatibility: 'strict', keyRing: ring, sign: { algorithms: ['HS256'] }, verify: { algorithms: ['HS256'] } });
  const oldToken = await runtime.sign({ sub: 'u' }, { alg: 'HS256', expiresIn: '5m' });
  ring.rotate({ id: 'k2', material: second, algorithms: ['HS256'] }, { verifyFor: 600 });
  const newToken = await runtime.sign({ sub: 'u2' }, { alg: 'HS256', expiresIn: '5m' });
  assert.equal((await runtime.verify(oldToken)).sub, 'u');
  assert.equal((await runtime.verify(newToken)).sub, 'u2');
});

test('fluent token and verifier builders compose policy and claims', async () => {
  const secret = randomBytes(32);
  const runtime = new JwtRuntime({ compatibility: 'strict', key: secret, sign: { algorithms: ['HS256'] }, verify: { algorithms: ['HS256'] } });
  runtime.profile('custom-access', { typ: 'at+jwt', requiredClaims: ['iss', 'sub', 'aud', 'exp', 'iat'], maxLifetime: '10m' });
  const token = await runtime.profile('custom-access').token().issuer('issuer').subject('u').audience('api').expiresIn('5m').algorithm('HS256').sign();
  const result = await runtime.profile('custom-access').verifier(token).fromIssuer('issuer').forAudience('api').complete().verify();
  assert.equal(result.payload.sub, 'u');
  assert.equal(result.header.typ, 'at+jwt');
});

test('namespaced revocation and subject-wide revoked-before work', async () => {
  const cache = new MemoryCache();
  const secret = randomBytes(32);
  const revocation = new RevocationManager({ cache, application: 'app', environment: 'test', failClosed: true });
  const runtime = new JwtRuntime({ compatibility: 'strict', key: secret, revocation, sign: { algorithms: ['HS256'] }, verify: { algorithms: ['HS256'] } });
  const token = await runtime.sign({ sub: 'u', iss: 'issuer' }, { alg: 'HS256', jwtid: true, expiresIn: '5m' });
  assert.equal((await runtime.verify(token)).sub, 'u');
  await revocation.revoke(token, { decode: (value, opts) => runtime.constructor ? null : null }).catch(() => {});
  const decoded = await runtime.verify(token, { returnMetadata: true });
  await revocation.revoke({ payload: decoded.payload, header: decoded.header }, { ttl: 300 });
  await assert.rejects(() => runtime.verify(token), (error) => error.code === 'token_revoked');

  const other = await runtime.sign({ sub: 'u', iss: 'issuer' }, { alg: 'HS256', jwtid: true, expiresIn: '5m', clockTimestamp: 1000 });
  await revocation.revokeSubjectBefore('u', 1000, { issuer: 'issuer', ttl: 300 });
  await assert.rejects(() => runtime.verify(other, { clockTimestamp: 1001 }), (error) => error.code === 'token_revoked');
});

test('runtime emits bounded metrics', async () => {
  const secret = randomBytes(32);
  const runtime = new JwtRuntime({ key: secret, sign: { algorithms: ['HS256'] }, verify: { algorithms: ['HS256'] } });
  const token = await runtime.sign({ sub: 'u' }, { alg: 'HS256' });
  await runtime.verify(token);
  const snapshot = runtime.metrics.snapshot();
  assert.ok(snapshot.counters.some((entry) => entry.key.includes('operations_total')));
  assert.match(runtime.metrics.prometheus(), /rawnode_jwt_operations_total/);
});

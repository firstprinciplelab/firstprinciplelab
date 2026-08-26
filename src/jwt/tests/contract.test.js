'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { sign } from '../src/jwt/signer.js';
import { verify, verifySafe } from '../src/jwt/verifier.js';

const cases = [];
for (const alg of ['HS256', 'HS384', 'HS512']) cases.push([alg, () => ({ privateKey: randomBytes(64), publicKey: null })]);
for (const alg of ['RS256', 'RS384', 'RS512', 'PS256', 'PS384', 'PS512']) cases.push([alg, () => generateKeyPairSync('rsa', { modulusLength: 2048 })]);
for (const [alg, curve] of [['ES256', 'P-256'], ['ES384', 'P-384'], ['ES512', 'P-521']]) cases.push([alg, () => generateKeyPairSync('ec', { namedCurve: curve })]);
cases.push(['Ed25519', () => generateKeyPairSync('ed25519')]);
cases.push(['Ed448', () => generateKeyPairSync('ed448')]);
cases.push(['EdDSA', () => generateKeyPairSync('ed25519')]);

for (const [alg, generate] of cases) {
  test(`${alg} remains sign/verify compatible`, async () => {
    const pair = generate();
    const signingKey = pair.privateKey;
    const verificationKey = pair.publicKey || pair.privateKey;
    const token = await sign({ sub: 'user-1', role: 'admin' }, signingKey, { alg, algorithms: [alg], jwtid: true, expiresIn: '5m' });
    const payload = await verify(token, verificationKey, { algorithms: [alg], subject: 'user-1' });
    assert.equal(payload.sub, 'user-1');
    assert.equal(payload.role, 'admin');
    assert.equal(typeof payload.jti, 'string');
  });
}

test('complete verification preserves the legacy {header,payload} shape', async () => {
  const secret = randomBytes(32);
  const token = await sign({ sub: 'u' }, secret, { alg: 'HS256' });
  const value = await verify(token, secret, { algorithms: ['HS256'], complete: true });
  assert.deepEqual(Object.keys(value).sort(), ['header', 'payload']);
  assert.equal(value.header.alg, 'HS256');
});

test('verifySafe returns a discriminated result', async () => {
  const result = await verifySafe('not-a-token', randomBytes(32), { algorithms: ['HS256'] });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'invalid_token');
});

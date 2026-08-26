'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, generateKeyPairSync, randomBytes } from 'node:crypto';
import { sign } from '../src/jwt/signer.js';
import { verify } from '../src/jwt/verifier.js';
import { authenticate } from '../src/jwt/middleware/auth.js';
import { createMultiTenantKeyStore } from '../src/jwt/keys/MultiTenantKeyStore.js';
import { forgeHmacToken, rawToken } from './helpers.js';


test('RSA JWK cannot be coerced into an HMAC secret', async () => {
  const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = publicKey.export({ format: 'jwk' });
  const token = forgeHmacToken({ alg: 'HS256', typ: 'JWT', kid: 'rsa' }, { sub: 'attacker' }, String(jwk));
  await assert.rejects(() => verify(token, { getKey: async () => jwk }, { algorithms: ['HS256'] }), (error) => error.code === 'invalid_key');
});

test('prototype-chain kid values are never resolved', async () => {
  const secret = randomBytes(32);
  const token = await sign({ sub: 'u' }, secret, { alg: 'HS256', kid: 'constructor' });
  await assert.rejects(() => verify(token, {}, { algorithms: ['HS256'] }), (error) => error.code === 'key_not_found');
});

test('prototype-chain tenant values are never resolved', async () => {
  const store = createMultiTenantKeyStore({ tenants: { safe: randomBytes(32) }, resolveTenant: () => 'constructor' });
  await assert.rejects(() => store.getKey(null, {}, rawToken('{"alg":"HS256"}', '{"sub":"u"}')), (error) => error.code === 'key_not_found');
});

test('strict parser rejects non-canonical Base64URL', async () => {
  const secret = randomBytes(32);
  const token = await sign({ sub: 'u' }, secret, { alg: 'HS256' });
  const [header, payload, signature] = token.split('.');
  await assert.rejects(() => verify(`${header}=.${payload}.${signature}`, secret, { algorithms: ['HS256'], compatibility: 'strict' }), (error) => error.code === 'invalid_header');
});

test('strict parser rejects duplicate protected-header members', async () => {
  const secret = randomBytes(32);
  const headerJson = '{"alg":"HS256","alg":"HS256","typ":"JWT"}';
  const payloadJson = '{"sub":"u"}';
  const h = Buffer.from(headerJson).toString('base64url');
  const p = Buffer.from(payloadJson).toString('base64url');
  const s = createHmac('sha256', secret).update(`${h}.${p}`).digest('base64url');
  await assert.rejects(() => verify(`${h}.${p}.${s}`, secret, { algorithms: ['HS256'], compatibility: 'strict' }), (error) => error.code === 'invalid_header');
});

test('production profile enforces exact exp boundary', async () => {
  const secret = randomBytes(32);
  const token = await sign({ sub: 'u', exp: 1000, iat: 900 }, secret, { alg: 'HS256', noTimestamp: true, clockTimestamp: 900 });
  await assert.rejects(() => verify(token, secret, { algorithms: ['HS256'], compatibility: 'production', clockTimestamp: 1000 }), (error) => error.code === 'token_expired');
  const legacy = await verify(token, secret, { algorithms: ['HS256'], compatibility: 'v1', clockTimestamp: 1000 });
  assert.equal(legacy.sub, 'u');
});

test('production profile rejects weak HMAC secrets', async () => {
  await assert.rejects(() => sign({ sub: 'u' }, 'short', { alg: 'HS256', compatibility: 'production', algorithms: ['HS256'] }), (error) => error.code === 'invalid_key');
});

test('production profile requires an algorithm allow-list or key-bound algorithm', async () => {
  const secret = randomBytes(32);
  const token = await sign({ sub: 'u' }, secret, { alg: 'HS256' });
  await assert.rejects(() => verify(token, secret, { compatibility: 'production' }), (error) => error.code === 'jwt_configuration_error');
});

test('optional production middleware ignores missing credentials but rejects presented invalid credentials', async () => {
  const secret = randomBytes(32);
  const middleware = authenticate({ secret, credentialsRequired: false, compatibility: 'production', algorithms: ['HS256'] });
  let nextCount = 0;
  const response = () => ({ headers: {}, statusCode: 0, setHeader(k, v) { this.headers[k] = v; }, end(body) { this.body = body; } });
  await middleware({ headers: {} }, response(), () => { nextCount++; });
  assert.equal(nextCount, 1);
  const res = response();
  await middleware({ headers: { authorization: 'Bearer invalid.jwt.value' } }, res, () => { nextCount++; });
  assert.equal(nextCount, 1);
  assert.equal(res.statusCode, 401);
});

'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { JwksKeyStore } from '../src/jwt/keys/JwksKeyStore.js';
import { sign } from '../src/jwt/signer.js';
import { verify } from '../src/jwt/verifier.js';
import { responseJson } from './helpers.js';


test('JWKS store verifies rotated keys and negative-caches unknown kids', async () => {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...pair.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
  let fetches = 0;
  const store = new JwksKeyStore({
    jwksUri: 'http://127.0.0.1/jwks', allowInsecureHttp: true, allowPrivateNetworks: true,
    coolDown: 0, negativeTtl: 60,
    fetch: async () => { fetches++; return responseJson({ keys: [jwk] }); },
  });
  const token = await sign({ sub: 'u' }, pair.privateKey, { alg: 'RS256', kid: 'k1' });
  assert.equal((await verify(token, store, { algorithms: ['RS256'] })).sub, 'u');
  const missing = await sign({ sub: 'u' }, pair.privateKey, { alg: 'RS256', kid: 'missing' });
  await assert.rejects(() => verify(missing, store, { algorithms: ['RS256'] }), (error) => error.code === 'key_not_found');
  const afterFirstMiss = fetches;
  await assert.rejects(() => verify(missing, store, { algorithms: ['RS256'] }), (error) => error.code === 'key_not_found');
  assert.equal(fetches, afterFirstMiss);
});

test('JWKS store rejects duplicate kid and private material', async () => {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pub = { ...pair.publicKey.export({ format: 'jwk' }), kid: 'dup', alg: 'RS256' };
  const duplicate = new JwksKeyStore({ jwksUri: 'http://127.0.0.1/jwks', allowInsecureHttp: true, allowPrivateNetworks: true, fetch: async () => responseJson({ keys: [pub, pub] }) });
  await assert.rejects(() => duplicate.warmup(), (error) => error.code === 'jwks_validation_failed');

  const priv = { ...pair.privateKey.export({ format: 'jwk' }), kid: 'private', alg: 'RS256' };
  const privateStore = new JwksKeyStore({ jwksUri: 'http://127.0.0.1/jwks', allowInsecureHttp: true, allowPrivateNetworks: true, fetch: async () => responseJson({ keys: [priv] }) });
  await assert.rejects(() => privateStore.warmup(), (error) => error.code === 'jwks_validation_failed');
});

test('JWKS stale keys survive transient failures but not malformed rotations', async () => {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...pair.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' };
  let mode = 'ok';
  const store = new JwksKeyStore({
    jwksUri: 'http://127.0.0.1/jwks', allowInsecureHttp: true, allowPrivateNetworks: true,
    cacheTtl: 1, staleTtl: 60, coolDown: 0,
    fetch: async () => {
      if (mode === 'network') throw new Error('network');
      if (mode === 'malformed') return responseJson({ nope: true });
      return responseJson({ keys: [jwk] }, { headers: { 'cache-control': 'max-age=1' } });
    },
  });
  await store.warmup();
  mode = 'network';
  assert.equal(await store.refresh({ force: true }), false);
  mode = 'malformed';
  await assert.rejects(
    () => store.refresh({ force: true, overrideBackoff: true }),
    (error) => error.code === 'jwks_validation_failed',
  );
});

test('JWKS requires an explicit JSON Content-Type in hardened mode', async () => {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...pair.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' };
  const store = new JwksKeyStore({
    jwksUri: 'http://127.0.0.1/jwks',
    allowInsecureHttp: true,
    allowPrivateNetworks: true,
    fetch: async () => ({
      status: 200,
      ok: true,
      headers: new Headers(),
      text: async () => JSON.stringify({ keys: [jwk] }),
    }),
  });
  await assert.rejects(() => store.warmup(), (error) => error.code === 'jwks_validation_failed');
});

test('JWKS honors Retry-After and suppresses repeated refreshes during backoff', async () => {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...pair.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' };
  let mode = 'ok';
  let fetches = 0;
  const store = new JwksKeyStore({
    jwksUri: 'http://127.0.0.1/jwks',
    allowInsecureHttp: true,
    allowPrivateNetworks: true,
    coolDown: 0,
    cacheTtl: 1,
    staleTtl: 60,
    backoffJitter: 0,
    fetch: async () => {
      fetches++;
      if (mode === 'limited') return responseJson({ error: 'limited' }, { status: 429, headers: { 'retry-after': '60' } });
      return responseJson({ keys: [jwk] }, { headers: { 'cache-control': 'max-age=1' } });
    },
  });

  await store.warmup();
  mode = 'limited';
  assert.equal(await store.refresh({ force: true }), false);
  const afterFailure = fetches;
  assert.equal(await store.refresh({ force: true }), false);
  assert.equal(fetches, afterFailure);
  assert.equal(store.health().throttled, true);
  assert.ok(store.snapshot().nextRefreshAt > Date.now());
});

test('closing a JWKS store aborts an in-flight request', async () => {
  const store = new JwksKeyStore({
    jwksUri: 'http://127.0.0.1/slow-jwks',
    allowInsecureHttp: true,
    allowPrivateNetworks: true,
    sharedInflight: false,
    timeout: 30_000,
    fetch: async (_url, options) => await new Promise((resolve, reject) => {
      const onAbort = () => reject(options.signal.reason || new Error('aborted'));
      options.signal.addEventListener('abort', onAbort, { once: true });
    }),
  });
  const warming = store.warmup();
  await new Promise((resolve) => setImmediate(resolve));
  store.close();
  await assert.rejects(() => warming, (error) => error.code === 'jwks_fetch_failed');
  assert.equal(store.health().state, 'closed');
});

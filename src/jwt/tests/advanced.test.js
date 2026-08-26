'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { encrypt, decryptJwe } from '../src/jwt/jwe/index.js';
import { createDPoPProof, verifyDPoPProof } from '../src/jwt/oauth/dpop.js';
import { confirmationClaim } from '../src/jwt/oauth/confirmation.js';
import { exportPublicJwk, jwkThumbprint } from '../src/jwt/keys/JwkThumbprint.js';
import { sign } from '../src/jwt/signer.js';
import { verify } from '../src/jwt/verifier.js';
import { MemoryCache } from './helpers.js';

for (const alg of ['dir', 'RSA-OAEP-256', 'ECDH-ES']) {
  test(`compact JWE ${alg} round-trips authenticated JSON`, async () => {
    let publicKey;
    let privateKey;
    if (alg === 'dir') publicKey = privateKey = randomBytes(32);
    else if (alg === 'RSA-OAEP-256') ({ publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }));
    else ({ publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' }));
    const token = await encrypt({ hello: 'world' }, publicKey, { alg });
    assert.equal(token.split('.').length, 5);
    assert.deepEqual(await decryptJwe(token, privateKey), { hello: 'world' });
    const tampered = `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`;
    await assert.rejects(() => decryptJwe(tampered, privateKey), (error) => error.code === 'jwe_authentication_failed');
  });
}

test('DPoP binds proof to method, URI, access token, and replay cache', async () => {
  const pair = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const cache = new MemoryCache();
  const proof = await createDPoPProof({ method: 'POST', url: 'https://api.example.test/items', accessToken: 'access' }, pair.privateKey, { alg: 'ES256' });
  const result = await verifyDPoPProof(proof, { method: 'POST', url: 'https://api.example.test/items', accessToken: 'access', replayCache: cache });
  assert.equal(result.claims.htm, 'POST');
  await assert.rejects(() => verifyDPoPProof(proof, { method: 'POST', url: 'https://api.example.test/items', accessToken: 'access', replayCache: cache }), (error) => error.code === 'dpop_replay');
});

test('verification enforces cnf.jkt confirmation-key binding', async () => {
  const signingKey = randomBytes(32);
  const proofKey = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const publicJwk = await exportPublicJwk(proofKey.publicKey);
  const jkt = jwkThumbprint(publicJwk);
  const token = await sign({ sub: 'u', cnf: confirmationClaim({ jkt }) }, signingKey, { alg: 'HS256' });

  assert.equal((await verify(token, signingKey, { algorithms: ['HS256'], confirmationJkt: jkt })).sub, 'u');
  await assert.rejects(
    () => verify(token, signingKey, { algorithms: ['HS256'], confirmationJkt: 'different-thumbprint' }),
    (error) => error.code === 'invalid_claim',
  );
});

test('DPoP proof is bound to an access token cnf.jkt claim', async () => {
  const pair = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const publicJwk = await exportPublicJwk(pair.publicKey);
  const thumbprint = jwkThumbprint(publicJwk);
  const proof = await createDPoPProof({ method: 'GET', url: 'https://api.example.test/profile' }, pair.privateKey);

  const valid = await verifyDPoPProof(proof, {
    method: 'GET',
    url: 'https://api.example.test/profile',
    accessTokenPayload: { cnf: { jkt: thumbprint } },
  });
  assert.equal(valid.thumbprint, thumbprint);

  await assert.rejects(
    () => verifyDPoPProof(proof, {
      method: 'GET',
      url: 'https://api.example.test/profile',
      accessTokenPayload: { cnf: { jkt: 'wrong' } },
    }),
    (error) => error.code === 'invalid_dpop_proof',
  );
});

test('JWE rejects duplicate protected-header members before decryption', async () => {
  const header = Buffer.from('{"alg":"dir","alg":"dir","enc":"A256GCM"}').toString('base64url');
  const iv = randomBytes(12).toString('base64url');
  const tag = randomBytes(16).toString('base64url');
  await assert.rejects(
    () => decryptJwe(`${header}..${iv}..${tag}`, randomBytes(32)),
    (error) => error.code === 'jwe_error' && /Duplicate/.test(error.message),
  );
});

test('JWE applies plaintext and compact-segment size limits', async () => {
  const key = randomBytes(32);
  await assert.rejects(
    () => encrypt('x'.repeat(33), key, { alg: 'dir', maxPlaintextBytes: 32 }),
    (error) => error.code === 'token_too_large',
  );
  const token = await encrypt('hello', key, { alg: 'dir' });
  await assert.rejects(
    () => decryptJwe(token, key, { maxCiphertextBytes: 2 }),
    (error) => error.code === 'token_too_large',
  );
});

test('JWE key unwrap and content authentication failures are indistinguishable', async () => {
  const recipient = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const wrong = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const token = await encrypt('secret', recipient.publicKey, { alg: 'RSA-OAEP-256' });
  await assert.rejects(
    () => decryptJwe(token, wrong.privateKey),
    (error) => error.code === 'jwe_authentication_failed' && error.message === 'JWE authentication failed',
  );
});

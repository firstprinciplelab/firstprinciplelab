'use strict';

import { createPublicKey, randomUUID } from 'node:crypto';
import { sign } from '../signer.js';
import { verify } from '../verifier.js';
import { splitCompactToken, parseProtectedHeader } from '../security/TokenParser.js';
import { exportPublicJwk, jwkThumbprint } from '../keys/JwkThumbprint.js';
import { hasPrivateJwkMaterial } from '../security/KeyClassifier.js';
import { DPoPError, RevocationBackendError } from '../utils/errors.js';
import { accessTokenHash, assertConfirmationBinding } from './confirmation.js';

const ALLOWED = Object.freeze(['ES256', 'ES384', 'ES512', 'RS256', 'RS384', 'RS512', 'PS256', 'PS384', 'PS512', 'Ed25519', 'Ed448']);

function normalizeUri(value) {
  const url = new URL(value);
  url.hash = '';
  url.username = '';
  url.password = '';
  return url.toString();
}

export async function createDPoPProof(input = {}, privateKey, options = {}) {
  if (!input.method || !input.url) throw new DPoPError('DPoP method and URL are required');
  const alg = options.alg || options.algorithm || 'ES256';
  if (!ALLOWED.includes(alg)) throw new DPoPError(`DPoP algorithm is not allowed: ${alg}`);
  const publicJwk = options.publicJwk || await exportPublicJwk(createPublicKey(privateKey));
  const payload = {
    jti: input.jti || randomUUID(),
    htm: String(input.method).toUpperCase(),
    htu: normalizeUri(input.url),
    iat: Number.isFinite(input.iat) ? Math.floor(input.iat) : Math.floor(Date.now() / 1000),
    ...(input.nonce ? { nonce: input.nonce } : {}),
    ...(input.accessToken ? { ath: accessTokenHash(input.accessToken) } : {}),
  };
  return await sign(payload, privateKey, {
    ...options,
    alg,
    typ: 'dpop+jwt',
    noTimestamp: true,
    header: { ...(options.header || {}), jwk: publicJwk },
    algorithms: [alg],
    compatibility: options.compatibility || 'strict',
  });
}

export async function verifyDPoPProof(proof, options = {}) {
  let header;
  try {
    const parts = splitCompactToken(proof, { compatibility: options.compatibility || 'production', limits: options.limits });
    header = parseProtectedHeader(parts.rawHeader, { compatibility: options.compatibility || 'production', limits: options.limits });
  } catch (cause) {
    throw cause instanceof DPoPError ? cause : new DPoPError('Malformed DPoP proof', { cause });
  }
  if (String(header.typ || '').toLowerCase() !== 'dpop+jwt') throw new DPoPError('DPoP proof typ must be dpop+jwt');
  if (!ALLOWED.includes(header.alg)) throw new DPoPError(`DPoP algorithm is not allowed: ${header.alg}`);
  if (!header.jwk || typeof header.jwk !== 'object' || header.jwk.kty === 'oct' || hasPrivateJwkMaterial(header.jwk)) {
    throw new DPoPError('DPoP proof must contain a public asymmetric jwk header');
  }

  let result;
  try {
    result = await verify(proof, header.jwk, {
      compatibility: options.compatibility || 'production',
      algorithms: [header.alg],
      requiredClaims: ['jti', 'htm', 'htu', 'iat'],
      maxAge: options.maxAge || '5m',
      maxIssuedAtFuture: options.maxIssuedAtFuture || 5,
      returnMetadata: true,
      clockTolerance: options.clockTolerance || 0,
    });
  } catch (cause) {
    throw new DPoPError('DPoP signature or claims are invalid', { cause });
  }
  const claims = result.payload;
  if (typeof claims.jti !== 'string' || !claims.jti) throw new DPoPError('DPoP jti must be a non-empty string');
  if (String(claims.htm).toUpperCase() !== String(options.method || '').toUpperCase()) throw new DPoPError('DPoP HTTP method mismatch');
  if (normalizeUri(claims.htu) !== normalizeUri(options.url)) throw new DPoPError('DPoP HTTP URI mismatch');
  if (options.nonce !== undefined && claims.nonce !== options.nonce) throw new DPoPError('DPoP nonce mismatch');
  if (options.accessToken !== undefined && claims.ath !== accessTokenHash(options.accessToken)) throw new DPoPError('DPoP access-token hash mismatch');

  const thumbprint = jwkThumbprint(header.jwk);
  if (options.accessTokenPayload) {
    try {
      assertConfirmationBinding(options.accessTokenPayload, { jkt: thumbprint }, { required: true });
    } catch (cause) {
      throw new DPoPError('DPoP proof key does not match the access-token confirmation claim', { cause });
    }
  }
  await enforceReplay(options.replayCache, thumbprint, claims.jti, claims.iat, options);
  return { ...result, thumbprint, claims, jwk: header.jwk };
}

async function enforceReplay(cache, thumbprint, jti, iat, options) {
  if (!cache) {
    if (options.replayRequired) throw new RevocationBackendError('DPoP replay cache is required');
    return;
  }
  const key = `${options.replayPrefix || 'rawnode:dpop:'}${thumbprint}:${jti}`;
  const ttl = Number(options.replayTtl) || 300;
  try {
    if (typeof cache.add === 'function') {
      if (await cache.add(key, iat, ttl) === false) throw new DPoPError('DPoP proof replay detected', { code: 'dpop_replay' });
      return;
    }
    if (typeof cache.setIfAbsent === 'function') {
      if (await cache.setIfAbsent(key, iat, ttl) === false) throw new DPoPError('DPoP proof replay detected', { code: 'dpop_replay' });
      return;
    }
    if (typeof cache.get !== 'function' || typeof cache.set !== 'function') throw new Error('Replay cache must expose add(), setIfAbsent(), or get()/set()');
    if (await cache.get(key)) throw new DPoPError('DPoP proof replay detected', { code: 'dpop_replay' });
    await cache.set(key, iat, ttl);
  } catch (error) {
    if (error instanceof DPoPError) throw error;
    if (options.replayRequired !== false) throw new RevocationBackendError('DPoP replay check failed', { cause: error });
  }
}

export const dpop = Object.freeze({ create: createDPoPProof, verify: verifyDPoPProof, algorithms: ALLOWED });
export default dpop;

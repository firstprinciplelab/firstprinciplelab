'use strict';

import { createHash, createPublicKey, X509Certificate, webcrypto } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { InvalidKeyError } from '../utils/errors.js';
import { isCryptoKey, isJwk, isNodeKeyObject, unwrap } from '../security/KeyClassifier.js';

const subtle = globalThis.crypto?.subtle || webcrypto?.subtle;
const PRIVATE_MEMBERS = new Set(['d', 'p', 'q', 'dp', 'dq', 'qi', 'oth', 'k']);

export function publicJwkMembers(jwk) {
  if (!jwk || typeof jwk !== 'object') throw new InvalidKeyError('JWK is required');
  if (jwk.kty === 'RSA') return { e: jwk.e, kty: 'RSA', n: jwk.n };
  if (jwk.kty === 'EC') return { crv: jwk.crv, kty: 'EC', x: jwk.x, y: jwk.y };
  if (jwk.kty === 'OKP') return { crv: jwk.crv, kty: 'OKP', x: jwk.x };
  if (jwk.kty === 'oct') return { k: jwk.k, kty: 'oct' };
  throw new InvalidKeyError(`Unsupported JWK kty: ${jwk.kty}`);
}

export function jwkThumbprint(jwk, options = {}) {
  const members = publicJwkMembers(jwk);
  const canonical = JSON.stringify(members);
  return createHash(options.hash || 'sha256').update(canonical).digest('base64url');
}

export async function exportPublicJwk(keyInput) {
  const { material } = unwrap(keyInput);
  if (material instanceof X509Certificate) return exportPublicJwk(material.publicKey);
  if (isJwk(material)) {
    if (material.kty === 'oct') throw new InvalidKeyError('Symmetric keys cannot be published in a public JWKS');
    const output = {};
    for (const [name, value] of Object.entries(material)) if (!PRIVATE_MEMBERS.has(name)) output[name] = value;
    return output;
  }
  if (isNodeKeyObject(material)) {
    const publicKey = material.type === 'private' ? createPublicKey(material) : material;
    return publicKey.export({ format: 'jwk' });
  }
  if (isCryptoKey(material)) {
    if (!subtle || material.type === 'private') {
      if (material.type === 'private') throw new InvalidKeyError('A public CryptoKey is required for JWKS publication');
    }
    const jwk = await subtle.exportKey('jwk', material);
    if (jwk.kty === 'oct') throw new InvalidKeyError('Symmetric keys cannot be published in a public JWKS');
    return jwk;
  }
  try {
    return createPublicKey(material).export({ format: 'jwk' });
  } catch (cause) {
    throw new InvalidKeyError('Failed to export public JWK', { cause });
  }
}

export function jwksEtag(jwks) {
  return `"${createHash('sha256').update(JSON.stringify(jwks)).digest('base64url')}"`;
}

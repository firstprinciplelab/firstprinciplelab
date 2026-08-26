import { createHmac, timingSafeEqual, webcrypto } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { getAlgConfig } from './index.js';

const subtle = globalThis.crypto?.subtle || webcrypto?.subtle;

function isCryptoKey(key) {
  return !!(key && typeof key === 'object' && key.algorithm && typeof key.algorithm.name === 'string');
}

/**
 * Computes the HMAC signature.
 *
 * @param {string} alg
 * @param {Buffer} input
 * @param {any} key - Node KeyObject/secret or WebCrypto CryptoKey
 * @returns {Promise<Buffer>}
 */
export async function sign(alg, input, key) {
  const cfg = getAlgConfig(alg);

  // WebCrypto path (non-blocking)
  if (subtle && isCryptoKey(key)) {
    const ab = await subtle.sign({ name: 'HMAC' }, key, input);
    return Buffer.from(new Uint8Array(ab));
  }

  // Node Crypto path (very fast; may be used for max throughput)
  const hmac = createHmac(cfg.nodeHash, key);
  hmac.update(input);
  return hmac.digest();
}

/**
 * Verifies the HMAC signature (constant-time comparison on Node path).
 *
 * @param {string} alg
 * @param {Buffer} input
 * @param {Buffer} signature
 * @param {any} key - Node KeyObject/secret or WebCrypto CryptoKey
 * @returns {Promise<boolean>}
 */
export async function verify(alg, input, signature, key) {
  const cfg = getAlgConfig(alg);

  // WebCrypto path (non-blocking, constant-time inside implementation)
  if (subtle && isCryptoKey(key)) {
    return subtle.verify({ name: 'HMAC' }, key, signature, input);
  }

  // Node Crypto path
  const hmac = createHmac(cfg.nodeHash, key);
  hmac.update(input);
  const expected = hmac.digest();

  if (expected.length !== signature.length) return false;
  return timingSafeEqual(expected, signature);
}

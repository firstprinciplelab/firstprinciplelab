import { createSign, createVerify, webcrypto } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { getAlgConfig } from './index.js';

const subtle = globalThis.crypto?.subtle || webcrypto?.subtle;

function isCryptoKey(key) {
  return !!(key && typeof key === 'object' && key.algorithm && typeof key.algorithm.name === 'string');
}

/**
 * Signs the input using ECDSA.
 * JWT expects the signature as raw (r || s) fixed-size, which WebCrypto returns,
 * and Node can return with dsaEncoding: 'ieee-p1363'.
 *
 * @param {string} alg
 * @param {Buffer} input
 * @param {any} privateKey - Node KeyObject or WebCrypto CryptoKey
 * @returns {Promise<Buffer>}
 */
export async function sign(alg, input, privateKey) {
  const cfg = getAlgConfig(alg);

  // WebCrypto path (non-blocking)
  if (subtle && isCryptoKey(privateKey)) {
    const ab = await subtle.sign({ name: 'ECDSA', hash: { name: cfg.webHash } }, privateKey, input);
    return Buffer.from(new Uint8Array(ab));
  }

  // Node Crypto fallback
  const signer = createSign(cfg.nodeHash);
  signer.update(input);
  const sig = signer.sign({ key: privateKey, dsaEncoding: 'ieee-p1363' });
  return Buffer.isBuffer(sig) ? sig : Buffer.from(sig);
}

/**
 * Verifies the ECDSA signature.
 *
 * @param {string} alg
 * @param {Buffer} input
 * @param {Buffer} signature
 * @param {any} publicKey - Node KeyObject or WebCrypto CryptoKey
 * @returns {Promise<boolean>}
 */
export async function verify(alg, input, signature, publicKey) {
  const cfg = getAlgConfig(alg);

  // WebCrypto path (non-blocking)
  if (subtle && isCryptoKey(publicKey)) {
    return subtle.verify({ name: 'ECDSA', hash: { name: cfg.webHash } }, publicKey, signature, input);
  }

  // Node Crypto fallback
  const verifier = createVerify(cfg.nodeHash);
  verifier.update(input);
  return verifier.verify({ key: publicKey, dsaEncoding: 'ieee-p1363' }, signature);
}

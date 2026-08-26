import { createSign, createVerify, constants, webcrypto } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { getAlgConfig } from './index.js';

const subtle = globalThis.crypto?.subtle || webcrypto?.subtle;

function isCryptoKey(key) {
  return !!(key && typeof key === 'object' && key.algorithm && typeof key.algorithm.name === 'string');
}

/**
 * Signs the input using RSA (RSASSA-PKCS1-v1_5 or RSA-PSS).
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
    if (cfg.scheme === 'RSA-PSS') {
      const ab = await subtle.sign({ name: 'RSA-PSS', saltLength: cfg.saltLength }, privateKey, input);
      return Buffer.from(new Uint8Array(ab));
    }
    // RSASSA-PKCS1-v1_5
    const ab = await subtle.sign({ name: 'RSASSA-PKCS1-v1_5' }, privateKey, input);
    return Buffer.from(new Uint8Array(ab));
  }

  // Node Crypto fallback
  if (cfg.scheme === 'RSA-PSS') {
    const signer = createSign(cfg.nodeHash);
    signer.update(input);
    const sig = signer.sign({ key: privateKey, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: cfg.saltLength });
    return Buffer.isBuffer(sig) ? sig : Buffer.from(sig);
  }

  const signer = createSign(cfg.nodeHash);
  signer.update(input);
  const sig = signer.sign({ key: privateKey, padding: constants.RSA_PKCS1_PADDING });
  return Buffer.isBuffer(sig) ? sig : Buffer.from(sig);
}

/**
 * Verifies the RSA signature.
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
    if (cfg.scheme === 'RSA-PSS') {
      return subtle.verify({ name: 'RSA-PSS', saltLength: cfg.saltLength }, publicKey, signature, input);
    }
    return subtle.verify({ name: 'RSASSA-PKCS1-v1_5' }, publicKey, signature, input);
  }

  // Node Crypto fallback
  const verifier = createVerify(cfg.nodeHash);
  verifier.update(input);

  if (cfg.scheme === 'RSA-PSS') {
    return verifier.verify({ key: publicKey, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: cfg.saltLength }, signature);
  }
  return verifier.verify({ key: publicKey, padding: constants.RSA_PKCS1_PADDING }, signature);
}

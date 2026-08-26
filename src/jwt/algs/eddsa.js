'use strict';

import { sign as nodeSign, verify as nodeVerify, webcrypto } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { getAlgConfig } from './index.js';

const subtle = globalThis.crypto?.subtle || webcrypto?.subtle;

function isCryptoKey(key) {
  return !!(key && typeof key === 'object' && key.algorithm && typeof key.algorithm.name === 'string' && typeof key.export !== 'function');
}

function cryptoName(alg, key) {
  const configured = getAlgConfig(alg).keyType;
  if (configured === 'ed25519') return 'Ed25519';
  if (configured === 'ed448') return 'Ed448';
  const name = key?.algorithm?.name || key?.asymmetricKeyType || '';
  return String(name).toLowerCase() === 'ed448' ? 'Ed448' : 'Ed25519';
}

export async function sign(alg, input, privateKey) {
  if (subtle && isCryptoKey(privateKey)) {
    const signature = await subtle.sign({ name: cryptoName(alg, privateKey) }, privateKey, input);
    return Buffer.from(signature);
  }
  return Buffer.from(nodeSign(null, input, privateKey));
}

export async function verify(alg, input, signature, publicKey) {
  if (subtle && isCryptoKey(publicKey)) {
    return await subtle.verify({ name: cryptoName(alg, publicKey) }, publicKey, signature, input);
  }
  return nodeVerify(null, input, publicKey, signature);
}

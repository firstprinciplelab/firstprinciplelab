'use strict';

import { createSecretKey, createPrivateKey, createPublicKey, X509Certificate, webcrypto } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { getAlgConfig } from '../algs/index.js';
import { decode } from './base64.js';
import { InvalidKeyError } from './errors.js';
import {
  assertKeyCompatible,
  classifyKey,
  isAsymmetricKey,
  isCryptoKey,
  isJwk,
  isNodeKeyObject,
  isNodeSecretKey,
  unwrap,
} from '../security/KeyClassifier.js';

const subtle = globalThis.crypto?.subtle || webcrypto?.subtle;
let MAX_CACHE_SIZE = 200;
const NODE_KEY_CACHE = new Map();
const WEBCRYPTO_KEY_CACHE = new Map();
const metrics = { nodeHits: 0, nodeMisses: 0, webHits: 0, webMisses: 0, imports: 0, failures: 0, evictions: 0 };

function lruGet(map, key, hitName) {
  if (!map.has(key)) return undefined;
  const value = map.get(key);
  map.delete(key);
  map.set(key, value);
  metrics[hitName]++;
  return value;
}

function lruSet(map, key, value) {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  if (map.size > MAX_CACHE_SIZE) {
    const oldest = map.keys().next().value;
    map.delete(oldest);
    metrics.evictions++;
  }
}

export { isAsymmetricKey, classifyKey, assertKeyCompatible };

export function setKeyCacheSize(max) {
  if (!Number.isFinite(max) || max <= 0) return;
  MAX_CACHE_SIZE = Math.floor(max);
  trim(NODE_KEY_CACHE);
  trim(WEBCRYPTO_KEY_CACHE);
}

function trim(map) {
  while (map.size > MAX_CACHE_SIZE) {
    map.delete(map.keys().next().value);
    metrics.evictions++;
  }
}

export function clearKeyCache() {
  NODE_KEY_CACHE.clear();
  WEBCRYPTO_KEY_CACHE.clear();
}

export function getKeyCacheMetrics() {
  return { ...metrics, maxSize: MAX_CACHE_SIZE, nodeInputs: NODE_KEY_CACHE.size, webInputs: WEBCRYPTO_KEY_CACHE.size };
}

function chooseBackend(alg, options = {}) {
  const mode = options.crypto || 'auto';
  if (mode === 'node') return 'node';
  if (mode === 'webcrypto') return subtle ? 'webcrypto' : 'node';
  if (options.nonBlocking) return subtle ? 'webcrypto' : 'node';
  const type = getAlgConfig(alg).type;
  if (type === 'hmac') return 'node';
  return subtle ? 'webcrypto' : 'node';
}

export async function getKey(keyInput, alg, usage, options = {}) {
  assertKeyCompatible(keyInput, alg, usage, options);
  const backend = chooseBackend(alg, options);
  const key = backend === 'webcrypto'
    ? await getWebCryptoKey(keyInput, alg, usage, options)
    : getNodeKeyObject(keyInput, alg, usage, options);
  assertKeyCompatible(key, alg, usage, options);
  return key;
}

function cacheSlot(alg, usage, options) {
  return `${alg}:${usage}:${options?.crypto || 'auto'}`;
}

function hmacRaw(input) {
  const { material } = unwrap(input);
  if (isJwk(material)) {
    if (material.kty !== 'oct' || typeof material.k !== 'string') throw new InvalidKeyError('HMAC JWK must be an oct key with "k"');
    try { return decode(material.k, { strict: true }); }
    catch (cause) { throw new InvalidKeyError('Invalid oct JWK key material', { cause }); }
  }
  if (isNodeSecretKey(material)) return material;
  if (Buffer.isBuffer(material)) return material;
  if (material instanceof Uint8Array) return Buffer.from(material.buffer, material.byteOffset, material.byteLength);
  if (material instanceof ArrayBuffer) return Buffer.from(material);
  if (typeof material === 'string') return Buffer.from(material, 'utf8');
  throw new InvalidKeyError('Unsupported HMAC key representation');
}

function asymmetricMaterial(input, usage) {
  const { material, wrapper } = unwrap(input);
  if (material instanceof X509Certificate) return material.publicKey;
  if (isJwk(material)) return { key: material, format: 'jwk' };
  if (wrapper) return wrapper;
  if (isNodeKeyObject(material)) {
    if (usage === 'verify' && material.type === 'private') return createPublicKey(material);
    return material;
  }
  return material;
}

function getNodeKeyObject(keyInput, alg, usage, options = {}) {
  const { material } = unwrap(keyInput);
  if (isNodeSecretKey(material)) return material;
  if (isNodeKeyObject(material)) {
    return usage === 'verify' && material.type === 'private' ? createPublicKey(material) : material;
  }
  if (isCryptoKey(material)) return material;

  const slot = cacheSlot(alg, usage, options);
  let inner = lruGet(NODE_KEY_CACHE, keyInput, 'nodeHits');
  if (!inner) {
    metrics.nodeMisses++;
    inner = new Map();
    lruSet(NODE_KEY_CACHE, keyInput, inner);
  }
  if (inner.has(slot)) return inner.get(slot);

  try {
    let keyObject;
    if (getAlgConfig(alg).type === 'hmac') {
      const raw = hmacRaw(keyInput);
      keyObject = isNodeSecretKey(raw) ? raw : createSecretKey(raw);
    } else {
      const input = asymmetricMaterial(keyInput, usage);
      keyObject = usage === 'sign' ? createPrivateKey(input) : createPublicKey(input);
    }
    assertKeyCompatible(keyObject, alg, usage, options);
    inner.set(slot, keyObject);
    return keyObject;
  } catch (cause) {
    metrics.failures++;
    if (cause instanceof InvalidKeyError) throw cause;
    throw new InvalidKeyError(`Failed to parse key for ${alg}`, { cause });
  }
}

function webImportConfig(alg, keyInput) {
  const config = getAlgConfig(alg);
  if (alg !== 'EdDSA') return config.webImport;
  const info = classifyKey(keyInput);
  if (info.family === 'ed448') return { name: 'Ed448' };
  if (info.family === 'ed25519') return { name: 'Ed25519' };
  throw new InvalidKeyError('Legacy EdDSA requires an Ed25519 or Ed448 key');
}

async function getWebCryptoKey(keyInput, alg, usage, options = {}) {
  if (!subtle) return getNodeKeyObject(keyInput, alg, usage, options);
  const { material } = unwrap(keyInput);
  if (isCryptoKey(material)) {
    if (!Array.isArray(material.usages) || !material.usages.includes(usage)) {
      throw new InvalidKeyError('Provided CryptoKey is missing required usage', { details: { usage, usages: material.usages } });
    }
    return material;
  }

  const slot = cacheSlot(alg, usage, options);
  let inner = lruGet(WEBCRYPTO_KEY_CACHE, keyInput, 'webHits');
  if (!inner) {
    metrics.webMisses++;
    inner = new Map();
    lruSet(WEBCRYPTO_KEY_CACHE, keyInput, inner);
  }
  if (inner.has(slot)) return await inner.get(slot);

  const promise = (async () => {
    metrics.imports++;
    const config = getAlgConfig(alg);
    const importConfig = webImportConfig(alg, keyInput);

    if (isJwk(material)) {
      try { return await subtle.importKey('jwk', material, importConfig, false, [usage]); }
      catch (cause) { throw new InvalidKeyError(`Failed to import JWK for ${alg}`, { cause }); }
    }

    if (config.type === 'hmac') {
      const raw = hmacRaw(keyInput);
      if (isNodeSecretKey(raw)) {
        const exported = raw.export();
        return await subtle.importKey('raw', exported, importConfig, false, [usage]);
      }
      try { return await subtle.importKey('raw', raw, importConfig, false, [usage]); }
      catch (cause) { throw new InvalidKeyError(`Failed to import HMAC key for ${alg}`, { cause }); }
    }

    const nodeKey = getNodeKeyObject(keyInput, alg, usage, { ...options, crypto: 'node' });
    const exportKey = usage === 'verify' && nodeKey.type === 'private' ? createPublicKey(nodeKey) : nodeKey;
    const derType = usage === 'sign' ? 'pkcs8' : 'spki';
    let der;
    try { der = exportKey.export({ format: 'der', type: derType }); }
    catch (cause) { throw new InvalidKeyError(`Failed to export ${alg} key as ${derType}`, { cause }); }
    try { return await subtle.importKey(derType, der, importConfig, false, [usage]); }
    catch (cause) { throw new InvalidKeyError(`Failed to import ${alg} key into WebCrypto`, { cause }); }
  })();

  inner.set(slot, promise);
  try {
    const imported = await promise;
    assertKeyCompatible(imported, alg, usage, options);
    inner.set(slot, imported);
    return imported;
  } catch (error) {
    metrics.failures++;
    inner.delete(slot);
    throw error;
  }
}

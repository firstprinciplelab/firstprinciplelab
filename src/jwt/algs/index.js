'use strict';

import * as hmac from './hmac.js';
import * as rsa from './rsa.js';
import * as ecdsa from './ecdsa.js';
import * as eddsa from './eddsa.js';

const BUILT_INS = {
  HS256: { type: 'hmac', family: 'hmac', nodeHash: 'sha256', webHash: 'SHA-256', webImport: { name: 'HMAC', hash: 'SHA-256' } },
  HS384: { type: 'hmac', family: 'hmac', nodeHash: 'sha384', webHash: 'SHA-384', webImport: { name: 'HMAC', hash: 'SHA-384' } },
  HS512: { type: 'hmac', family: 'hmac', nodeHash: 'sha512', webHash: 'SHA-512', webImport: { name: 'HMAC', hash: 'SHA-512' } },

  RS256: { type: 'rsa', family: 'rsa', scheme: 'RSASSA-PKCS1-v1_5', nodeHash: 'sha256', webHash: 'SHA-256', webImport: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } },
  RS384: { type: 'rsa', family: 'rsa', scheme: 'RSASSA-PKCS1-v1_5', nodeHash: 'sha384', webHash: 'SHA-384', webImport: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-384' } },
  RS512: { type: 'rsa', family: 'rsa', scheme: 'RSASSA-PKCS1-v1_5', nodeHash: 'sha512', webHash: 'SHA-512', webImport: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-512' } },

  PS256: { type: 'rsa', family: 'rsa', scheme: 'RSA-PSS', nodeHash: 'sha256', webHash: 'SHA-256', saltLength: 32, webImport: { name: 'RSA-PSS', hash: 'SHA-256' } },
  PS384: { type: 'rsa', family: 'rsa', scheme: 'RSA-PSS', nodeHash: 'sha384', webHash: 'SHA-384', saltLength: 48, webImport: { name: 'RSA-PSS', hash: 'SHA-384' } },
  PS512: { type: 'rsa', family: 'rsa', scheme: 'RSA-PSS', nodeHash: 'sha512', webHash: 'SHA-512', saltLength: 64, webImport: { name: 'RSA-PSS', hash: 'SHA-512' } },

  ES256: { type: 'ecdsa', family: 'ec', nodeHash: 'sha256', webHash: 'SHA-256', namedCurve: 'P-256', signatureBytes: 64, webImport: { name: 'ECDSA', namedCurve: 'P-256' } },
  ES384: { type: 'ecdsa', family: 'ec', nodeHash: 'sha384', webHash: 'SHA-384', namedCurve: 'P-384', signatureBytes: 96, webImport: { name: 'ECDSA', namedCurve: 'P-384' } },
  ES512: { type: 'ecdsa', family: 'ec', nodeHash: 'sha512', webHash: 'SHA-512', namedCurve: 'P-521', signatureBytes: 132, webImport: { name: 'ECDSA', namedCurve: 'P-521' } },

  Ed25519: { type: 'eddsa', family: 'okp', keyType: 'ed25519', webImport: { name: 'Ed25519' } },
  Ed448: { type: 'eddsa', family: 'okp', keyType: 'ed448', webImport: { name: 'Ed448' } },
  // Legacy polymorphic identifier. Production policies should prefer fully-specified names.
  EdDSA: { type: 'eddsa', family: 'okp', keyType: null, legacy: true, webImport: null },
};

const CATALOG = new Map(Object.entries(BUILT_INS));
const REGISTRY = new Map();

for (const alg of ['HS256', 'HS384', 'HS512']) REGISTRY.set(alg, hmac);
for (const alg of ['RS256', 'RS384', 'RS512', 'PS256', 'PS384', 'PS512']) REGISTRY.set(alg, rsa);
for (const alg of ['ES256', 'ES384', 'ES512']) REGISTRY.set(alg, ecdsa);
for (const alg of ['Ed25519', 'Ed448', 'EdDSA']) REGISTRY.set(alg, eddsa);

export const ALGORITHMS = new Proxy(Object.create(null), {
  get(_target, property) { return typeof property === 'string' ? CATALOG.get(property) : undefined; },
  has(_target, property) { return typeof property === 'string' && CATALOG.has(property); },
  ownKeys() { return Array.from(CATALOG.keys()); },
  getOwnPropertyDescriptor(_target, property) {
    if (typeof property !== 'string' || !CATALOG.has(property)) return undefined;
    return { configurable: true, enumerable: true, writable: false, value: CATALOG.get(property) };
  },
});

export function isSupportedAlgorithm(alg) { return typeof alg === 'string' && CATALOG.has(alg); }

export function getAlgConfig(alg) {
  const config = CATALOG.get(alg);
  if (!config) throw new Error(`Algorithm '${alg}' is not supported.`);
  return config;
}

export function getImplementation(alg) {
  const implementation = REGISTRY.get(alg);
  if (!implementation) throw new Error(`Algorithm '${alg}' is not supported.`);
  return implementation;
}

export function listAlgorithms(options = {}) {
  return Array.from(CATALOG.entries())
    .filter(([, config]) => options.includeLegacy !== false || config.legacy !== true)
    .map(([name, config]) => ({ name, ...config }));
}

export function registerAlgorithm(name, config, implementation, options = {}) {
  if (typeof name !== 'string' || !name) throw new TypeError('Algorithm name is required');
  if (!config || typeof config !== 'object') throw new TypeError('Algorithm configuration is required');
  if (!implementation || typeof implementation.sign !== 'function' || typeof implementation.verify !== 'function') {
    throw new TypeError('Algorithm implementation must expose sign() and verify()');
  }
  if (CATALOG.has(name) && options.replace !== true) throw new Error(`Algorithm '${name}' is already registered.`);
  CATALOG.set(name, Object.freeze({ ...config, custom: true }));
  REGISTRY.set(name, implementation);
  return () => unregisterAlgorithm(name, { allowBuiltIn: false });
}

export function unregisterAlgorithm(name, options = {}) {
  if (Object.prototype.hasOwnProperty.call(BUILT_INS, name) && options.allowBuiltIn !== true) return false;
  REGISTRY.delete(name);
  return CATALOG.delete(name);
}

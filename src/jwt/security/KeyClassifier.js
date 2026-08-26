'use strict';

import { Buffer } from 'node:buffer';
import { X509Certificate } from 'node:crypto';
import { decode } from '../utils/base64.js';
import { getAlgConfig } from '../algs/index.js';
import { InvalidKeyError } from '../utils/errors.js';
import { resolveCompatibilityProfile, resolveProfileFromOptions } from '../compatibility/CompatibilityProfile.js';

const PEM_LABEL = /-----BEGIN ([A-Z0-9 ]+)-----/;

function isNodeKeyObject(value) {
  return !!(value && typeof value === 'object' && typeof value.export === 'function' && typeof value.type === 'string' && 'asymmetricKeyType' in value);
}

function isNodeSecretKey(value) {
  return !!(value && typeof value === 'object' && typeof value.export === 'function' && value.type === 'secret');
}

function isCryptoKey(value) {
  return !!(value && typeof value === 'object' && value.algorithm && typeof value.algorithm.name === 'string' && !isNodeKeyObject(value) && !isNodeSecretKey(value));
}

function isJwk(value) {
  return !!(value && typeof value === 'object' && !Buffer.isBuffer(value) && typeof value.kty === 'string');
}

function unwrap(value) {
  if (!value || typeof value !== 'object' || Buffer.isBuffer(value) || isJwk(value) || isNodeKeyObject(value) || isNodeSecretKey(value) || isCryptoKey(value) || value instanceof X509Certificate) {
    return { material: value, wrapper: null };
  }
  if (Object.prototype.hasOwnProperty.call(value, 'key')) return { material: value.key, wrapper: value };
  return { material: value, wrapper: null };
}

function familyFromAsymmetricType(type) {
  const normalized = String(type || '').toLowerCase();
  if (normalized === 'rsa' || normalized === 'rsa-pss') return 'rsa';
  if (normalized === 'ec') return 'ec';
  if (normalized === 'ed25519') return 'ed25519';
  if (normalized === 'ed448') return 'ed448';
  return normalized || 'asymmetric-unknown';
}

function normalizeCurve(curve) {
  const value = String(curve || '');
  const aliases = {
    prime256v1: 'P-256',
    secp256r1: 'P-256',
    secp384r1: 'P-384',
    secp521r1: 'P-521',
  };
  return aliases[value] || value || null;
}

function classifyPem(value) {
  const text = Buffer.isBuffer(value) ? value.toString('utf8') : String(value);
  const match = PEM_LABEL.exec(text);
  if (!match) return null;
  const label = match[1];
  const isPrivate = label.includes('PRIVATE KEY');
  const isPublic = label.includes('PUBLIC KEY') || label === 'CERTIFICATE' || label === 'X509 CERTIFICATE';
  let family = 'asymmetric-unknown';
  if (label.includes('RSA')) family = 'rsa';
  if (label.includes('EC')) family = 'ec';
  if (label.includes('ED25519')) family = 'ed25519';
  if (label.includes('ED448')) family = 'ed448';
  return {
    kind: label.includes('CERTIFICATE') ? 'certificate' : 'asymmetric',
    family,
    symmetry: 'asymmetric',
    type: isPrivate ? 'private' : isPublic ? 'public' : 'unknown',
    format: 'pem',
    label,
    bytes: Buffer.byteLength(text, 'utf8'),
  };
}

export function classifyKey(input) {
  const { material, wrapper } = unwrap(input);
  if (material == null) return { kind: 'unknown', family: 'unknown', symmetry: 'unknown', type: 'unknown', format: 'unknown', wrapper };

  if (material instanceof X509Certificate) {
    const classified = classifyKey(material.publicKey);
    return { ...classified, kind: 'certificate', format: 'x509', wrapper };
  }

  if (isNodeSecretKey(material)) {
    return {
      kind: 'secret', family: 'hmac', symmetry: 'symmetric', type: 'secret', format: 'keyobject',
      bits: Number.isFinite(material.symmetricKeySize) ? material.symmetricKeySize * 8 : undefined,
      bytes: Number.isFinite(material.symmetricKeySize) ? material.symmetricKeySize : undefined,
      wrapper,
    };
  }

  if (isNodeKeyObject(material)) {
    const details = material.asymmetricKeyDetails || {};
    return {
      kind: 'asymmetric',
      family: familyFromAsymmetricType(material.asymmetricKeyType),
      symmetry: 'asymmetric',
      type: material.type,
      format: 'keyobject',
      curve: normalizeCurve(details.namedCurve),
      bits: details.modulusLength,
      wrapper,
    };
  }

  if (isCryptoKey(material)) {
    const name = String(material.algorithm.name || '').toLowerCase();
    const family = name === 'hmac' ? 'hmac'
      : name.includes('rsa') ? 'rsa'
        : name === 'ecdsa' || name === 'ecdh' ? 'ec'
          : name === 'ed25519' ? 'ed25519'
            : name === 'ed448' ? 'ed448'
              : name || 'unknown';
    return {
      kind: material.type === 'secret' ? 'secret' : 'asymmetric',
      family,
      symmetry: material.type === 'secret' ? 'symmetric' : 'asymmetric',
      type: material.type,
      format: 'cryptokey',
      curve: normalizeCurve(material.algorithm.namedCurve),
      bits: Number.isFinite(material.algorithm.modulusLength) ? material.algorithm.modulusLength : Number.isFinite(material.algorithm.length) ? material.algorithm.length : undefined,
      usages: Array.isArray(material.usages) ? [...material.usages] : [],
      wrapper,
    };
  }

  if (isJwk(material)) {
    const family = material.kty === 'oct' ? 'hmac'
      : material.kty === 'RSA' ? 'rsa'
        : material.kty === 'EC' ? 'ec'
          : material.kty === 'OKP' && material.crv === 'Ed25519' ? 'ed25519'
            : material.kty === 'OKP' && material.crv === 'Ed448' ? 'ed448'
              : String(material.kty).toLowerCase();
    let bytes;
    if (material.kty === 'oct' && typeof material.k === 'string') {
      try { bytes = decode(material.k, { strict: true }).length; } catch { bytes = undefined; }
    }
    return {
      kind: material.kty === 'oct' ? 'secret' : 'asymmetric',
      family,
      symmetry: material.kty === 'oct' ? 'symmetric' : 'asymmetric',
      type: material.kty === 'oct' ? 'secret' : hasPrivateJwkMaterial(material) ? 'private' : 'public',
      format: 'jwk',
      curve: normalizeCurve(material.crv),
      alg: material.alg,
      use: material.use,
      usages: Array.isArray(material.key_ops) ? [...material.key_ops] : undefined,
      bytes,
      bits: bytes === undefined ? undefined : bytes * 8,
      wrapper,
    };
  }

  if (typeof material === 'string' || Buffer.isBuffer(material) || material instanceof Uint8Array || material instanceof ArrayBuffer) {
    const buffer = typeof material === 'string'
      ? Buffer.from(material, 'utf8')
      : material instanceof ArrayBuffer
        ? Buffer.from(material)
        : Buffer.from(material.buffer, material.byteOffset || 0, material.byteLength);
    const pem = classifyPem(buffer);
    if (pem) return { ...pem, wrapper };
    return { kind: 'secret', family: 'hmac', symmetry: 'symmetric', type: 'secret', format: typeof material === 'string' ? 'string' : 'raw', bytes: buffer.length, bits: buffer.length * 8, wrapper };
  }

  return { kind: 'unknown', family: 'unknown', symmetry: 'unknown', type: 'unknown', format: 'object', wrapper };
}

export function hasPrivateJwkMaterial(jwk) {
  return !!(jwk && typeof jwk === 'object' && ['d', 'p', 'q', 'dp', 'dq', 'qi', 'oth'].some((name) => Object.prototype.hasOwnProperty.call(jwk, name)));
}

export function isAsymmetricKey(key) { return classifyKey(key).symmetry === 'asymmetric'; }
export function isSymmetricKey(key) { return classifyKey(key).symmetry === 'symmetric'; }

export function assertKeyCompatible(key, alg, usage, options = {}) {
  const config = getAlgConfig(alg);
  const profile = resolveProfileFromOptions(options);
  const info = classifyKey(key);

  if (info.kind === 'unknown') throw new InvalidKeyError(`Unsupported key representation for ${alg}`, { details: { alg, usage, format: info.format } });
  if (usage !== 'sign' && usage !== 'verify') throw new InvalidKeyError(`Invalid key usage: ${usage}`);

  if (info.format === 'jwk') {
    const material = unwrap(key).material;
    if (typeof material.use === 'string' && material.use !== 'sig') throw new InvalidKeyError('JWK use must be "sig"');
    if (Array.isArray(material.key_ops) && !material.key_ops.includes(usage)) {
      throw new InvalidKeyError(`JWK key_ops does not allow ${usage}`);
    }
    if (typeof material.alg === 'string' && material.alg !== alg && !(alg === 'EdDSA' && (material.alg === 'Ed25519' || material.alg === 'Ed448'))) {
      throw new InvalidKeyError(`JWK alg '${material.alg}' is incompatible with '${alg}'`);
    }
  }

  if (info.usages && !info.usages.includes(usage)) throw new InvalidKeyError(`CryptoKey is missing '${usage}' usage`);
  if (usage === 'sign' && info.symmetry === 'asymmetric' && info.type !== 'private' && info.type !== 'unknown') {
    throw new InvalidKeyError(`Signing with ${alg} requires a private key`);
  }
  if (usage === 'verify' && info.symmetry === 'asymmetric' && !['public', 'private', 'unknown'].includes(info.type)) {
    throw new InvalidKeyError(`Verification with ${alg} requires a public or private key`);
  }

  if (config.type === 'hmac') {
    if (info.symmetry !== 'symmetric' || info.family !== 'hmac') {
      throw new InvalidKeyError('Algorithm confusion rejected: HMAC algorithms require symmetric secret material', {
        code: 'invalid_key', details: { alg, detectedFamily: info.family, detectedType: info.type },
      });
    }
    const minimum = Number.isFinite(options.minimumHmacBytes) ? options.minimumHmacBytes : profile.minimumHmacBytes;
    if (minimum > 0 && Number.isFinite(info.bytes) && info.bytes < minimum) {
      throw new InvalidKeyError(`HMAC secret must be at least ${minimum} bytes`, { details: { bytes: info.bytes, minimum } });
    }
    return info;
  }

  if (info.symmetry !== 'asymmetric') {
    throw new InvalidKeyError(`Algorithm confusion rejected: ${alg} requires asymmetric key material`, { details: { alg, detectedFamily: info.family } });
  }

  const familyAllowed = info.family === 'asymmetric-unknown' || info.family === 'unknown';
  if (config.type === 'rsa' && info.family !== 'rsa' && !familyAllowed) throw new InvalidKeyError(`${alg} requires an RSA key`);
  if (config.type === 'ecdsa' && info.family !== 'ec' && !familyAllowed) throw new InvalidKeyError(`${alg} requires an EC key`);
  if (config.type === 'eddsa') {
    const accepted = alg === 'EdDSA' ? ['ed25519', 'ed448'] : [config.keyType];
    if (!accepted.includes(info.family) && !familyAllowed) throw new InvalidKeyError(`${alg} requires a compatible OKP key`);
  }

  if (config.type === 'ecdsa' && info.curve && normalizeCurve(info.curve) !== config.namedCurve) {
    throw new InvalidKeyError(`${alg} requires curve ${config.namedCurve}`, { details: { curve: info.curve } });
  }
  if (config.type === 'rsa') {
    const minimum = Number.isFinite(options.minimumRsaBits) ? options.minimumRsaBits : profile.minimumRsaBits;
    if (minimum > 0 && Number.isFinite(info.bits) && info.bits < minimum) {
      throw new InvalidKeyError(`RSA key must be at least ${minimum} bits`, { details: { bits: info.bits, minimum } });
    }
  }
  return info;
}

export { isNodeKeyObject, isNodeSecretKey, isCryptoKey, isJwk, unwrap, normalizeCurve };

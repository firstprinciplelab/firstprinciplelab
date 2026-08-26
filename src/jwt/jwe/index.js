'use strict';

import { Buffer } from 'node:buffer';
import { createPrivateKey, createPublicKey, randomBytes, webcrypto } from 'node:crypto';
import { encode, decode, encodeJSON, decodeJSON } from '../utils/base64.js';
import {
  hasPrivateJwkMaterial,
  isCryptoKey,
  isJwk,
  isNodeKeyObject,
  unwrap,
} from '../security/KeyClassifier.js';
import { findDuplicateObjectKey } from '../security/TokenParser.js';
import { assertBoundedJson, isPlainObject } from '../utils/object.js';
import { JWEError, InvalidKeyError, TokenTooLargeError } from '../utils/errors.js';

const subtle = globalThis.crypto?.subtle || webcrypto?.subtle;
const decoder = new TextDecoder('utf-8', { fatal: true });
const SUPPORTED_ALGS = new Set(['dir', 'RSA-OAEP-256', 'ECDH-ES']);
const SUPPORTED_ENC = new Set(['A256GCM']);

const DEFAULT_LIMITS = Object.freeze({
  maxTokenBytes: 1024 * 1024,
  maxHeaderBytes: 16 * 1024,
  maxEncryptedKeyBytes: 16 * 1024,
  maxIvBytes: 64,
  maxCiphertextBytes: 1024 * 1024,
  maxTagBytes: 64,
  maxPlaintextBytes: 1024 * 1024,
  maxJsonDepth: 32,
  maxJsonKeys: 4096,
  maxArrayItems: 10000,
  maxStringBytes: 64 * 1024,
});

function ensureCrypto() {
  if (!subtle) throw new JWEError('WebCrypto is required for non-blocking JWE operations');
}
function uint32(value) {
  const output = Buffer.allocUnsafe(4);
  output.writeUInt32BE(value >>> 0, 0);
  return output;
}
function lengthPrefix(value) { return Buffer.concat([uint32(value.length), value]); }
function bytes(value) {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  if (value instanceof ArrayBuffer) return Buffer.from(value);
  if (typeof value === 'string') return Buffer.from(value, 'utf8');
  throw new InvalidKeyError('Expected byte-oriented key material');
}
function limits(options = {}) {
  const source = { ...DEFAULT_LIMITS, ...(options.limits || {}) };
  for (const key of Object.keys(DEFAULT_LIMITS)) {
    const direct = options[key];
    if (Number.isSafeInteger(direct) && direct >= 0) source[key] = direct;
    if (!Number.isSafeInteger(source[key]) || source[key] < 0) source[key] = DEFAULT_LIMITS[key];
  }
  return source;
}
function encodedLimit(decodedBytes) {
  return Math.ceil(decodedBytes / 3) * 4 + 4;
}
function assertEncodedSegment(segment, name, maxDecodedBytes, allowEmpty = false) {
  if (typeof segment !== 'string' || (!allowEmpty && segment.length === 0)) {
    throw new JWEError(`Invalid JWE ${name} segment`);
  }
  if (segment.length > encodedLimit(maxDecodedBytes)) {
    throw new TokenTooLargeError(`JWE ${name} exceeds ${maxDecodedBytes} bytes`);
  }
}
function assertDecodedSegment(value, name, maxBytes) {
  if (value.length > maxBytes) throw new TokenTooLargeError(`JWE ${name} exceeds ${maxBytes} bytes`);
  return value;
}
function authenticationFailure(cause) {
  return new JWEError('JWE authentication failed', {
    cause,
    code: 'jwe_authentication_failed',
    status: 401,
    expose: true,
    publicMessage: 'JWE authentication failed',
  });
}

function normalizePlaintext(value, options, header, activeLimits) {
  let output;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array || value instanceof ArrayBuffer) output = bytes(value);
  else if (typeof value === 'string') output = Buffer.from(value, 'utf8');
  else {
    header.cty ??= 'application/json';
    output = Buffer.from(JSON.stringify(value), 'utf8');
  }
  if (output.length > activeLimits.maxPlaintextBytes) {
    throw new TokenTooLargeError(`JWE plaintext exceeds ${activeLimits.maxPlaintextBytes} bytes`);
  }
  return output;
}

async function importAesKey(raw, usage) {
  const keyBytes = bytes(raw);
  if (keyBytes.length !== 32) throw new InvalidKeyError('A256GCM requires a 32-byte key');
  return await subtle.importKey('raw', keyBytes, { name: 'AES-GCM', length: 256 }, false, [usage]);
}

async function importRsaKey(input, usage) {
  const { material } = unwrap(input);
  if (isCryptoKey(material)) {
    if (!material.usages.includes(usage)) throw new InvalidKeyError(`RSA CryptoKey is missing '${usage}' usage`);
    return material;
  }
  if (isJwk(material)) return await subtle.importKey('jwk', material, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, [usage]);
  const nodeKey = isNodeKeyObject(material)
    ? (usage === 'encrypt' && material.type === 'private' ? createPublicKey(material) : material)
    : usage === 'encrypt' ? createPublicKey(material) : createPrivateKey(material);
  const type = usage === 'encrypt' ? 'spki' : 'pkcs8';
  const der = nodeKey.export({ format: 'der', type });
  return await subtle.importKey(type, der, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, [usage]);
}

async function keyToJwk(input, usage) {
  const { material } = unwrap(input);
  if (isJwk(material)) return material;
  if (isCryptoKey(material)) return await subtle.exportKey('jwk', material);
  const key = isNodeKeyObject(material)
    ? (usage === 'public' && material.type === 'private' ? createPublicKey(material) : material)
    : usage === 'public' ? createPublicKey(material) : createPrivateKey(material);
  return key.export({ format: 'jwk' });
}

async function importEcdhKey(input, usage, curve) {
  const { material } = unwrap(input);
  if (isCryptoKey(material)) return material;
  const jwk = await keyToJwk(input, usage === 'deriveBits' ? 'private' : 'public');
  const namedCurve = curve || jwk.crv;
  if (!['P-256', 'P-384', 'P-521'].includes(namedCurve)) throw new InvalidKeyError(`Unsupported ECDH curve: ${namedCurve}`);
  return await subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve }, false, usage === 'deriveBits' ? ['deriveBits'] : []);
}

function curveBits(curve) { return curve === 'P-256' ? 256 : curve === 'P-384' ? 384 : 528; }

async function concatKdf(sharedSecret, algorithmId, apu, apv, bits = 256) {
  const otherInfo = Buffer.concat([
    lengthPrefix(Buffer.from(algorithmId, 'utf8')),
    lengthPrefix(apu || Buffer.alloc(0)),
    lengthPrefix(apv || Buffer.alloc(0)),
    uint32(bits),
  ]);
  const rounds = Math.ceil(bits / 256);
  const output = [];
  for (let counter = 1; counter <= rounds; counter++) {
    const digest = await subtle.digest('SHA-256', Buffer.concat([uint32(counter), Buffer.from(sharedSecret), otherInfo]));
    output.push(Buffer.from(digest));
  }
  return Buffer.concat(output).subarray(0, bits / 8);
}

async function deriveEcdhEncryptionKey(recipientPublicKey, protectedHeader) {
  const recipientJwk = await keyToJwk(recipientPublicKey, 'public');
  const curve = recipientJwk.crv;
  const recipient = await importEcdhKey(recipientJwk, 'public', curve);
  const ephemeral = await subtle.generateKey({ name: 'ECDH', namedCurve: curve }, true, ['deriveBits']);
  const shared = await subtle.deriveBits({ name: 'ECDH', public: recipient }, ephemeral.privateKey, curveBits(curve));
  const apu = protectedHeader.apu ? decode(protectedHeader.apu, { strict: true }) : Buffer.alloc(0);
  const apv = protectedHeader.apv ? decode(protectedHeader.apv, { strict: true }) : Buffer.alloc(0);
  const cek = await concatKdf(shared, protectedHeader.enc, apu, apv, 256);
  const epk = await subtle.exportKey('jwk', ephemeral.publicKey);
  delete epk.key_ops;
  delete epk.ext;
  protectedHeader.epk = epk;
  return cek;
}

async function deriveEcdhDecryptionKey(recipientPrivateKey, header) {
  if (!isPlainObject(header.epk) || hasPrivateJwkMaterial(header.epk)) throw authenticationFailure();
  const curve = header.epk.crv;
  const privateKey = await importEcdhKey(recipientPrivateKey, 'deriveBits', curve);
  const publicKey = await importEcdhKey(header.epk, 'public', curve);
  const shared = await subtle.deriveBits({ name: 'ECDH', public: publicKey }, privateKey, curveBits(curve));
  const apu = header.apu ? decode(header.apu, { strict: true }) : Buffer.alloc(0);
  const apv = header.apv ? decode(header.apv, { strict: true }) : Buffer.alloc(0);
  return await concatKdf(shared, header.enc, apu, apv, 256);
}

function validateProtectedHeader(header, text, activeLimits) {
  if (!isPlainObject(header)) throw new JWEError('JWE protected header must be a JSON object');
  const duplicate = findDuplicateObjectKey(text);
  if (duplicate) throw new JWEError(`Duplicate JWE protected-header member: ${duplicate}`);
  assertBoundedJson(header, activeLimits, { rejectDangerousKeys: true });
  if (!SUPPORTED_ALGS.has(header.alg) || !SUPPORTED_ENC.has(header.enc)) throw new JWEError('Unsupported JWE algorithm');
  if (header.zip !== undefined || header.crit !== undefined) throw new JWEError('Unsupported JWE protected header');
  if (header.alg === 'ECDH-ES' && (!isPlainObject(header.epk) || hasPrivateJwkMaterial(header.epk))) {
    throw new JWEError('Invalid ECDH-ES ephemeral public key');
  }
  return header;
}

export async function encrypt(plaintext, key, options = {}) {
  ensureCrypto();
  const activeLimits = limits(options);
  const header = { alg: options.alg || 'dir', enc: options.enc || 'A256GCM', ...(options.header || {}) };
  header.alg = options.alg || header.alg;
  header.enc = options.enc || header.enc;
  if (!SUPPORTED_ALGS.has(header.alg)) throw new JWEError(`Unsupported JWE alg: ${header.alg}`);
  if (!SUPPORTED_ENC.has(header.enc)) throw new JWEError(`Unsupported JWE enc: ${header.enc}`);
  if (header.zip !== undefined) throw new JWEError('JWE compression is not supported');
  if (header.crit !== undefined) throw new JWEError('JWE critical headers are not supported');
  assertBoundedJson(header, activeLimits, { rejectDangerousKeys: true });

  const data = normalizePlaintext(plaintext, options, header, activeLimits);
  const iv = randomBytes(12);
  let cek;
  let encryptedKey = Buffer.alloc(0);
  if (header.alg === 'dir') cek = bytes(key);
  else if (header.alg === 'RSA-OAEP-256') {
    cek = randomBytes(32);
    const rsa = await importRsaKey(key, 'encrypt');
    encryptedKey = Buffer.from(await subtle.encrypt({ name: 'RSA-OAEP' }, rsa, cek));
  } else cek = await deriveEcdhEncryptionKey(key, header);

  const protectedSegment = encodeJSON(header);
  if (Buffer.byteLength(Buffer.from(protectedSegment, 'base64url')) > activeLimits.maxHeaderBytes) {
    throw new TokenTooLargeError(`JWE header exceeds ${activeLimits.maxHeaderBytes} bytes`);
  }
  assertDecodedSegment(encryptedKey, 'encrypted key', activeLimits.maxEncryptedKeyBytes);
  const aad = Buffer.from(protectedSegment, 'ascii');
  const aes = await importAesKey(cek, 'encrypt');
  const encrypted = Buffer.from(await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, aes, data));
  const tag = encrypted.subarray(encrypted.length - 16);
  const ciphertext = encrypted.subarray(0, encrypted.length - 16);
  assertDecodedSegment(ciphertext, 'ciphertext', activeLimits.maxCiphertextBytes);
  const token = `${protectedSegment}.${encode(encryptedKey)}.${encode(iv)}.${encode(ciphertext)}.${encode(tag)}`;
  if (Buffer.byteLength(token) > activeLimits.maxTokenBytes) {
    throw new TokenTooLargeError(`JWE exceeds ${activeLimits.maxTokenBytes} bytes`);
  }
  return options.complete ? { token, header, encryptedKey, iv, ciphertext, tag } : token;
}

export async function decryptJwe(token, key, options = {}) {
  ensureCrypto();
  const activeLimits = limits(options);
  if (typeof token !== 'string') throw new JWEError('JWE must be a string');
  if (Buffer.byteLength(token) > activeLimits.maxTokenBytes) {
    throw new TokenTooLargeError(`JWE exceeds ${activeLimits.maxTokenBytes} bytes`);
  }
  const parts = token.split('.');
  if (parts.length !== 5) throw new JWEError('Compact JWE must have 5 parts');
  assertEncodedSegment(parts[0], 'header', activeLimits.maxHeaderBytes);
  assertEncodedSegment(parts[1], 'encrypted key', activeLimits.maxEncryptedKeyBytes, true);
  assertEncodedSegment(parts[2], 'IV', activeLimits.maxIvBytes);
  assertEncodedSegment(parts[3], 'ciphertext', activeLimits.maxCiphertextBytes, true);
  assertEncodedSegment(parts[4], 'authentication tag', activeLimits.maxTagBytes);

  let decodedHeader;
  try {
    decodedHeader = decodeJSON(parts[0], { strict: true, strictUtf8: true, returnText: true });
  } catch (cause) {
    throw new JWEError('Invalid JWE protected header', { cause });
  }
  const header = validateProtectedHeader(decodedHeader.value, decodedHeader.text, activeLimits);

  let encryptedKey;
  let iv;
  let ciphertext;
  let tag;
  try {
    encryptedKey = assertDecodedSegment(decode(parts[1], { strict: true, allowEmpty: true }), 'encrypted key', activeLimits.maxEncryptedKeyBytes);
    iv = assertDecodedSegment(decode(parts[2], { strict: true }), 'IV', activeLimits.maxIvBytes);
    ciphertext = assertDecodedSegment(decode(parts[3], { strict: true, allowEmpty: true }), 'ciphertext', activeLimits.maxCiphertextBytes);
    tag = assertDecodedSegment(decode(parts[4], { strict: true }), 'authentication tag', activeLimits.maxTagBytes);
    if (iv.length !== 12 || tag.length !== 16) throw new Error('invalid IV or tag');
  } catch (cause) {
    if (cause instanceof TokenTooLargeError) throw cause;
    throw authenticationFailure(cause);
  }

  let plaintext;
  try {
    let cek;
    if (header.alg === 'dir') {
      if (encryptedKey.length) throw new Error('unexpected encrypted key');
      cek = bytes(key);
    } else if (header.alg === 'RSA-OAEP-256') {
      const rsa = await importRsaKey(key, 'decrypt');
      cek = Buffer.from(await subtle.decrypt({ name: 'RSA-OAEP' }, rsa, encryptedKey));
    } else {
      if (encryptedKey.length) throw new Error('unexpected encrypted key');
      cek = await deriveEcdhDecryptionKey(key, header);
    }
    const aes = await importAesKey(cek, 'decrypt');
    plaintext = Buffer.from(await subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: Buffer.from(parts[0], 'ascii'), tagLength: 128 },
      aes,
      Buffer.concat([ciphertext, tag]),
    ));
  } catch (cause) {
    if (cause instanceof TokenTooLargeError) throw cause;
    throw authenticationFailure(cause);
  }

  if (plaintext.length > activeLimits.maxPlaintextBytes) {
    throw new TokenTooLargeError(`JWE plaintext exceeds ${activeLimits.maxPlaintextBytes} bytes`);
  }

  let value = plaintext;
  if (options.raw !== true) {
    let text;
    try { text = decoder.decode(plaintext); }
    catch (cause) { throw new JWEError('Decrypted JWE plaintext is not valid UTF-8', { cause }); }
    if (options.json === true || header.cty === 'application/json' || header.cty === 'JWT+JSON') {
      try {
        value = JSON.parse(text);
        assertBoundedJson(value, activeLimits, { rejectDangerousKeys: options.rejectDangerousKeys !== false });
      } catch (cause) {
        throw new JWEError('Decrypted JWE payload is not valid bounded JSON', { cause });
      }
    } else value = text;
  }
  return options.complete ? { header, plaintext, value } : value;
}

export async function signThenEncrypt(payload, signingKey, encryptionKey, options = {}) {
  const sign = options.sign || options.jwt?.sign;
  if (typeof sign !== 'function') throw new JWEError('signThenEncrypt() requires options.sign');
  const jwt = await sign(payload, signingKey, options.signOptions || {});
  return await encrypt(jwt, encryptionKey, {
    ...(options.encryptOptions || {}),
    header: { cty: 'JWT', ...(options.encryptOptions?.header || {}) },
  });
}

export async function decryptThenVerify(token, decryptionKey, verificationKey, options = {}) {
  const verify = options.verify || options.jwt?.verify;
  if (typeof verify !== 'function') throw new JWEError('decryptThenVerify() requires options.verify');
  const jwt = await decryptJwe(token, decryptionKey, { ...(options.decryptOptions || {}), raw: false });
  return await verify(jwt, verificationKey, options.verifyOptions || {});
}

export const jwe = Object.freeze({
  encrypt,
  decrypt: decryptJwe,
  signThenEncrypt,
  decryptThenVerify,
  algorithms: Object.freeze([...SUPPORTED_ALGS]),
  encryptions: Object.freeze([...SUPPORTED_ENC]),
});
export default jwe;

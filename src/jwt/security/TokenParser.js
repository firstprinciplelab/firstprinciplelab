'use strict';

import { Buffer } from 'node:buffer';
import { decode, decodeJSON } from '../utils/base64.js';
import { assertBoundedJson, isPlainObject } from '../utils/object.js';
import {
  InvalidCriticalHeaderError,
  InvalidHeaderError,
  InvalidPayloadError,
  InvalidTokenError,
  TokenTooLargeError,
} from '../utils/errors.js';
import { resolveCompatibilityProfile, resolveProfileFromOptions } from '../compatibility/CompatibilityProfile.js';

function byteLength(value) {
  return Buffer.byteLength(value, 'utf8');
}

function effectiveProfile(options = {}) {
  return resolveProfileFromOptions(options);
}

export function splitCompactToken(token, options = {}) {
  if (typeof token !== 'string') throw new InvalidTokenError('Token must be a string');
  const profile = effectiveProfile(options);
  const limits = { ...profile.limits, ...(options.limits || {}) };
  const tokenBytes = byteLength(token);
  if (tokenBytes > limits.maxTokenBytes) {
    throw new TokenTooLargeError(`JWT exceeds ${limits.maxTokenBytes} bytes`, { details: { tokenBytes } });
  }

  const first = token.indexOf('.');
  if (first === -1) throw new InvalidTokenError('JWT must have 3 parts');
  const second = token.indexOf('.', first + 1);
  if (second === -1 || token.indexOf('.', second + 1) !== -1) throw new InvalidTokenError('JWT must have 3 parts');

  const rawHeader = token.slice(0, first);
  const rawPayload = token.slice(first + 1, second);
  const rawSignature = token.slice(second + 1);
  if (!rawHeader || !rawPayload || !rawSignature) throw new InvalidTokenError('JWT must have 3 non-empty parts');

  const headerBytes = byteLength(rawHeader);
  const payloadBytes = byteLength(rawPayload);
  const signatureBytes = byteLength(rawSignature);
  if (headerBytes > limits.maxHeaderBytes) throw new TokenTooLargeError(`JWT header exceeds ${limits.maxHeaderBytes} bytes`);
  if (payloadBytes > limits.maxPayloadBytes) throw new TokenTooLargeError(`JWT payload exceeds ${limits.maxPayloadBytes} bytes`);
  if (signatureBytes > limits.maxSignatureBytes) throw new TokenTooLargeError(`JWT signature exceeds ${limits.maxSignatureBytes} bytes`);

  return { rawHeader, rawPayload, rawSignature, profile, limits, tokenBytes };
}

export function parseProtectedHeader(rawHeader, options = {}) {
  const profile = effectiveProfile(options);
  let decoded;
  try {
    decoded = decodeJSON(rawHeader, {
      strict: options.strictBase64Url ?? profile.strictBase64Url,
      strictUtf8: options.strictUtf8 ?? profile.strictUtf8,
      returnText: true,
    });
  } catch (cause) {
    throw new InvalidHeaderError('Invalid header encoding', { cause });
  }

  const header = decoded.value;
  if (!isPlainObject(header)) throw new InvalidHeaderError('JWT protected header must be a JSON object');
  if ((options.rejectDuplicateHeaderKeys ?? profile.rejectDuplicateHeaderKeys) === true) {
    const duplicate = findDuplicateObjectKey(decoded.text);
    if (duplicate) throw new InvalidHeaderError(`Duplicate protected header member: ${duplicate}`);
  }

  try {
    assertBoundedJson(header, { ...profile.limits, ...(options.limits || {}) }, {
      rejectDangerousKeys: options.rejectDangerousKeys ?? profile.rejectDangerousKeys,
    });
  } catch (cause) {
    throw cause instanceof InvalidHeaderError
      ? cause
      : new InvalidHeaderError(cause.message || 'Invalid protected header', { cause });
  }

  validateCriticalHeaders(header, options);
  validateHeaderIdentifiers(header, { profile, ...options });
  return header;
}

export function parsePayload(rawPayload, options = {}) {
  const profile = effectiveProfile(options);
  let payload;
  try {
    payload = decodeJSON(rawPayload, {
      strict: options.strictBase64Url ?? profile.strictBase64Url,
      strictUtf8: options.strictUtf8 ?? profile.strictUtf8,
    });
  } catch (cause) {
    throw new InvalidPayloadError('Invalid payload encoding', { cause });
  }
  if (!isPlainObject(payload)) throw new InvalidPayloadError('JWT payload must be a JSON object');
  assertBoundedJson(payload, { ...profile.limits, ...(options.limits || {}) }, {
    rejectDangerousKeys: options.rejectDangerousKeys ?? profile.rejectDangerousKeys,
  });
  return payload;
}

export function parseSignature(rawSignature, options = {}) {
  const profile = effectiveProfile(options);
  try {
    return decode(rawSignature, { strict: options.strictBase64Url ?? profile.strictBase64Url, allowEmpty: false });
  } catch (cause) {
    throw new InvalidTokenError('Invalid signature encoding', { cause });
  }
}

export function parseCompactJwt(token, options = {}) {
  const parts = splitCompactToken(token, options);
  const header = parseProtectedHeader(parts.rawHeader, { ...options, profile: parts.profile });
  const payload = parsePayload(parts.rawPayload, { ...options, profile: parts.profile });
  const signature = parseSignature(parts.rawSignature, { ...options, profile: parts.profile });
  return { ...parts, header, payload, signature };
}

export function validateCriticalHeaders(header, options = {}) {
  if (header.b64 === false) {
    throw new InvalidCriticalHeaderError('Unencoded JWS payloads (b64=false) are not supported');
  }
  if (header.crit === undefined) return;
  if (!Array.isArray(header.crit) || header.crit.length === 0) {
    throw new InvalidCriticalHeaderError('The "crit" header must be a non-empty array');
  }
  const supported = new Set(options.supportedCriticalHeaders || []);
  const seen = new Set();
  for (const name of header.crit) {
    if (typeof name !== 'string' || name.length === 0 || seen.has(name)) {
      throw new InvalidCriticalHeaderError('The "crit" header contains an invalid member');
    }
    seen.add(name);
    if (!Object.prototype.hasOwnProperty.call(header, name)) {
      throw new InvalidCriticalHeaderError(`Critical header "${name}" is not present`);
    }
    if (!supported.has(name)) throw new InvalidCriticalHeaderError(`Unsupported critical header: ${name}`);
  }
}

function validateHeaderIdentifiers(header, options = {}) {
  const limits = { ...options.profile?.limits, ...(options.limits || {}) };
  if (header.kid !== undefined) {
    if (typeof header.kid !== 'string' || !header.kid || byteLength(header.kid) > limits.maxKidBytes || /[\u0000-\u001f\u007f]/.test(header.kid)) {
      throw new InvalidHeaderError('Invalid "kid" header');
    }
  }
  if (header.typ !== undefined && (typeof header.typ !== 'string' || byteLength(header.typ) > 256)) {
    throw new InvalidHeaderError('Invalid "typ" header');
  }
  if (header.cty !== undefined && (typeof header.cty !== 'string' || byteLength(header.cty) > 256)) {
    throw new InvalidHeaderError('Invalid "cty" header');
  }
}

/** Returns the first duplicated object key anywhere in valid JSON, or null. */
export function findDuplicateObjectKey(text) {
  let index = 0;
  const whitespace = () => { while (/\s/.test(text[index] || '')) index++; };

  const readString = () => {
    const start = index;
    index++;
    let escaped = false;
    while (index < text.length) {
      const char = text[index++];
      if (escaped) { escaped = false; continue; }
      if (char === '\\') { escaped = true; continue; }
      if (char === '"') return JSON.parse(text.slice(start, index));
    }
    return '';
  };

  const skipPrimitive = () => {
    while (index < text.length && !/[\s,}\]]/.test(text[index])) index++;
  };

  const parseValue = () => {
    whitespace();
    const char = text[index];
    if (char === '"') { readString(); return null; }
    if (char === '{') return parseObject();
    if (char === '[') {
      index++;
      whitespace();
      if (text[index] === ']') { index++; return null; }
      while (index < text.length) {
        const duplicate = parseValue();
        if (duplicate) return duplicate;
        whitespace();
        if (text[index] === ']') { index++; return null; }
        index++;
      }
      return null;
    }
    skipPrimitive();
    return null;
  };

  const parseObject = () => {
    const seen = new Set();
    index++;
    whitespace();
    if (text[index] === '}') { index++; return null; }
    while (index < text.length) {
      whitespace();
      const key = readString();
      if (seen.has(key)) return key;
      seen.add(key);
      whitespace();
      index++; // colon
      const duplicate = parseValue();
      if (duplicate) return duplicate;
      whitespace();
      if (text[index] === '}') { index++; return null; }
      index++; // comma
    }
    return null;
  };

  whitespace();
  return text[index] === '{' ? parseObject() : null;
}

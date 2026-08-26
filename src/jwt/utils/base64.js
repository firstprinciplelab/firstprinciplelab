'use strict';

import { Buffer } from 'node:buffer';

const BASE64URL = /^[A-Za-z0-9_-]*$/;
const UTF8_FATAL = new TextDecoder('utf-8', { fatal: true });

export function encode(input) {
  if (typeof input === 'string') return Buffer.from(input, 'utf8').toString('base64url');
  if (Buffer.isBuffer(input)) return input.toString('base64url');
  if (input instanceof Uint8Array) return Buffer.from(input.buffer, input.byteOffset, input.byteLength).toString('base64url');
  if (input instanceof ArrayBuffer) return Buffer.from(input).toString('base64url');
  throw new TypeError('Base64URL encode expects a String, Buffer, Uint8Array, or ArrayBuffer.');
}

export function assertCanonicalBase64Url(input, options = {}) {
  if (typeof input !== 'string') throw new TypeError('Base64URL input must be a String.');
  if (!BASE64URL.test(input)) throw new TypeError('Invalid Base64URL alphabet.');
  if (input.length % 4 === 1) throw new TypeError('Invalid Base64URL length.');
  if (options.allowEmpty !== true && input.length === 0) throw new TypeError('Base64URL input must not be empty.');
  return true;
}

export function decode(input, options = {}) {
  if (typeof input !== 'string') throw new TypeError('Base64URL decode expects a String.');
  if (options.strict === true) assertCanonicalBase64Url(input, { allowEmpty: options.allowEmpty === true });
  const output = Buffer.from(input, 'base64url');
  if (options.strict === true && output.toString('base64url') !== input) {
    throw new TypeError('Non-canonical Base64URL encoding.');
  }
  return output;
}

export function encodeJSON(obj) {
  return Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
}

export function decodeUtf8(input, options = {}) {
  const bytes = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (options.fatal === true) return UTF8_FATAL.decode(bytes);
  return bytes.toString('utf8');
}

export function decodeJSON(input, options = {}) {
  const buffer = decode(input, { strict: options.strict === true, allowEmpty: false });
  const text = decodeUtf8(buffer, { fatal: options.strictUtf8 === true });
  const value = JSON.parse(text);
  return options.returnText === true ? { value, text, bytes: buffer } : value;
}

export function tryDecodeJSON(input, options = {}) {
  try {
    return { ok: true, value: decodeJSON(input, options) };
  } catch (error) {
    return { ok: false, error: /** @type {Error} */ (error) };
  }
}

'use strict';

import { b64urlEncode } from './Encoding.js';
import { hashError } from '../errors/HashError.js';

function focusedV1(value) {
  const seen = new WeakSet();
  function canonicalize(input) {
    if (input === null) return null;
    if (typeof input !== 'object') return input;
    if (Buffer.isBuffer(input)) return { type: 'Buffer', data: Array.from(input.values()) };
    if (Array.isArray(input)) return input.map(canonicalize);
    if (seen.has(input)) return '[Circular]';
    seen.add(input);
    const output = {};
    for (const key of Object.keys(input).sort()) output[key] = canonicalize(input[key]);
    return output;
  }
  return JSON.stringify(canonicalize(value));
}

function coreV1(value) {
  const seen = new Set();
  function encode(input) {
    if (input === null) return 'null';
    const type = typeof input;
    if (type === 'number' || type === 'boolean' || type === 'string') return JSON.stringify(input);
    if (Buffer.isBuffer(input)) return `{"$b64url":${JSON.stringify(b64urlEncode(input))}}`;
    if (Array.isArray(input)) return `[${input.map(encode).join(',')}]`;
    if (type === 'object') {
      if (seen.has(input)) throw hashError('PolicyViolationError', 'Cannot stringify cyclic structure');
      seen.add(input);
      const body = Object.keys(input).sort().map((key) => `${JSON.stringify(key)}:${encode(input[key])}`).join(',');
      seen.delete(input);
      return `{${body}}`;
    }
    return 'null';
  }
  return encode(value);
}

function appV1(value) {
  const seen = new WeakSet();
  function walk(input) {
    if (input !== null && typeof input === 'object') {
      if (seen.has(input)) throw hashError('PolicyViolationError', 'Converting circular structure to JSON');
      seen.add(input);
      if (Array.isArray(input)) return `[${input.map(walk).join(',')}]`;
      const body = Object.keys(input).sort().map((key) => `${JSON.stringify(key)}:${walk(input[key])}`).join(',');
      return `{${body}}`;
    }
    return JSON.stringify(input);
  }
  return walk(value);
}

function canonicalV2(value, options = {}) {
  const seen = new WeakMap();
  const maxDepth = options.maxDepth ?? 64;
  const maxKeys = options.maxKeys ?? 100_000;
  let keyCount = 0;

  function encode(input, depth, path) {
    if (depth > maxDepth) throw hashError('OversizeError', `Canonical value exceeds maximum depth of ${maxDepth}`);
    if (input === null) return 'null';
    const type = typeof input;

    if (type === 'string') return JSON.stringify(input.normalize(options.normalize || 'NFC'));
    if (type === 'boolean') return input ? 'true' : 'false';
    if (type === 'number') {
      if (!Number.isFinite(input)) throw hashError('PolicyViolationError', 'Canonical encoding does not allow non-finite numbers');
      if (Object.is(input, -0)) return '0';
      return JSON.stringify(input);
    }
    if (type === 'bigint') return `{"$bigint":${JSON.stringify(input.toString())}}`;
    if (type === 'undefined') return '{"$undefined":true}';
    if (type === 'symbol' || type === 'function') {
      throw hashError('PolicyViolationError', `Canonical encoding does not support ${type} values`);
    }

    if (Buffer.isBuffer(input) || ArrayBuffer.isView(input) || input instanceof ArrayBuffer) {
      const buffer = Buffer.isBuffer(input)
        ? input
        : input instanceof ArrayBuffer
          ? Buffer.from(input)
          : Buffer.from(input.buffer, input.byteOffset, input.byteLength);
      return `{"$bytes":${JSON.stringify(b64urlEncode(buffer))}}`;
    }
    if (input instanceof Date) {
      if (!Number.isFinite(input.getTime())) throw hashError('PolicyViolationError', 'Canonical encoding does not allow invalid dates');
      return `{"$date":${JSON.stringify(input.toISOString())}}`;
    }
    if (input instanceof RegExp) {
      return `{"$regexp":{"flags":${JSON.stringify(input.flags)},"source":${JSON.stringify(input.source)}}}`;
    }

    if (seen.has(input)) {
      if (options.cycles === 'reference') return `{"$ref":${JSON.stringify(seen.get(input))}}`;
      throw hashError('PolicyViolationError', 'Canonical encoding does not allow cyclic structures');
    }
    seen.set(input, path);

    if (Array.isArray(input)) {
      const output = `[${input.map((item, index) => encode(item, depth + 1, `${path}/${index}`)).join(',')}]`;
      seen.delete(input);
      return output;
    }
    if (input instanceof Map) {
      const entries = [];
      let index = 0;
      for (const [key, item] of input.entries()) {
        entries.push([encode(key, depth + 1, `${path}/key/${index}`), encode(item, depth + 1, `${path}/value/${index}`)]);
        index++;
      }
      entries.sort((a, b) => a[0].localeCompare(b[0]));
      const output = `{"$map":[${entries.map(([key, item]) => `[${key},${item}]`).join(',')}]}`;
      seen.delete(input);
      return output;
    }
    if (input instanceof Set) {
      const values = Array.from(input, (item, index) => encode(item, depth + 1, `${path}/${index}`)).sort();
      const output = `{"$set":[${values.join(',')}]}`;
      seen.delete(input);
      return output;
    }

    const prototype = Object.getPrototypeOf(input);
    if (prototype !== Object.prototype && prototype !== null && options.allowClassInstances !== true) {
      throw hashError('PolicyViolationError', `Canonical encoding does not allow class instance ${input.constructor?.name || '<anonymous>'}`);
    }

    const keys = Object.keys(input).sort();
    keyCount += keys.length;
    if (keyCount > maxKeys) throw hashError('OversizeError', `Canonical value exceeds ${maxKeys} keys`);
    const output = `{${keys.map((key) => `${JSON.stringify(key)}:${encode(input[key], depth + 1, `${path}/${escapePointer(key)}`)}`).join(',')}}`;
    seen.delete(input);
    return output;
  }

  return encode(value, 0, '#');
}

function escapePointer(value) {
  return String(value).replace(/~/g, '~0').replace(/\//g, '~1');
}

export class CanonicalEncoder {
  constructor(options = {}) {
    this.defaultVersion = options.defaultVersion || 'focused-v1';
  }

  stringify(value, options = {}) {
    const version = options.version || options.canonical || this.defaultVersion;
    if (version === false || version === 'none') return String(value);
    if (version === 'focused-v1') return focusedV1(value);
    if (version === 'core-v1') return coreV1(value);
    if (version === 'app-v1') return appV1(value);
    if (version === 'v2' || version === 'canonical-v2') return canonicalV2(value, options);
    throw hashError('PolicyViolationError', `Unknown canonical encoding version: ${version}`);
  }
}

export { focusedV1, coreV1, appV1, canonicalV2 };
export default CanonicalEncoder;

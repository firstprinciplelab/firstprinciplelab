'use strict';

// src/redis/utils/crc16.js

import { Buffer } from 'node:buffer';

export const REDIS_CLUSTER_SLOTS = 16384;
export const REDIS_CLUSTER_SLOT_MASK = 0x3fff;
export const REDIS_CLUSTER_CRC16_POLYNOMIAL = 0x1021;
export const REDIS_CLUSTER_CRC16_ALGORITHM = 'CRC16/XMODEM';

const DEFAULT_OPTIONS = Object.freeze({
  strictTypes: false,
  maxKeyBytes: 512 * 1024 * 1024,
  encoding: 'utf8',
});

const LEFT_BRACE = 123;  // {
const RIGHT_BRACE = 125; // }

const TABLE = new Uint16Array(256);

(function generateTable() {
  for (let i = 0; i < 256; i++) {
    let crc = i << 8;
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x8000) !== 0
        ? (crc << 1) ^ REDIS_CLUSTER_CRC16_POLYNOMIAL
        : (crc << 1);
    }
    TABLE[i] = crc & 0xffff;
  }
})();

export class RedisSlotError extends TypeError {
  constructor(message, options = {}) {
    super(message);
    this.name = 'RedisSlotError';
    this.code = options.code || 'REDIS_SLOT_INVALID_KEY';
    this.keyType = options.keyType;
    this.keyBytes = options.keyBytes;
    this.limit = options.limit;
    this.slot = options.slot;
    this.expectedSlot = options.expectedSlot;
    this.actualSlot = options.actualSlot;
    this.keyIndex = options.keyIndex;
    this.detail = options.detail;
  }
}

function normalizeOptions(options = undefined) {
  if (!options) return DEFAULT_OPTIONS;

  return {
    strictTypes: options.strictTypes === true,
    maxKeyBytes: Number.isFinite(Number(options.maxKeyBytes)) && Number(options.maxKeyBytes) >= 0
      ? Math.floor(Number(options.maxKeyBytes))
      : DEFAULT_OPTIONS.maxKeyBytes,
    encoding: typeof options.encoding === 'string' ? options.encoding : DEFAULT_OPTIONS.encoding,
  };
}

function keyTypeOf(key) {
  if (key === null) return 'null';
  if (key === undefined) return 'undefined';
  if (Buffer.isBuffer(key)) return 'buffer';
  if (key instanceof ArrayBuffer) return 'arraybuffer';
  if (ArrayBuffer.isView(key)) return key.constructor?.name || 'typedarray';
  return typeof key;
}

function assertKeySize(buf, options, keyType) {
  if (options.maxKeyBytes > 0 && buf.length > options.maxKeyBytes) {
    throw new RedisSlotError(`Redis key exceeds maxKeyBytes (${buf.length} > ${options.maxKeyBytes}).`, {
      code: 'REDIS_SLOT_KEY_TOO_LARGE',
      keyType,
      keyBytes: buf.length,
      limit: options.maxKeyBytes,
    });
  }
}

function toKeyBuffer(key, options = undefined) {
  const opts = normalizeOptions(options);
  const keyType = keyTypeOf(key);

  if (Buffer.isBuffer(key)) {
    assertKeySize(key, opts, keyType);
    return key;
  }

  if (typeof key === 'string') {
    const buf = Buffer.from(key, opts.encoding);
    assertKeySize(buf, opts, keyType);
    return buf;
  }

  if (key instanceof ArrayBuffer) {
    const buf = Buffer.from(key);
    assertKeySize(buf, opts, keyType);
    return buf;
  }

  if (ArrayBuffer.isView(key)) {
    const buf = Buffer.from(key.buffer, key.byteOffset, key.byteLength);
    assertKeySize(buf, opts, keyType);
    return buf;
  }

  if (opts.strictTypes) {
    throw new RedisSlotError(`Unsupported Redis key type in strict mode: ${keyType}.`, {
      code: 'REDIS_SLOT_UNSUPPORTED_KEY_TYPE',
      keyType,
    });
  }

  // Backward-compatible permissive mode:
  // Redis keys are bytes, but legacy callers may pass numbers/null/etc.
  // We intentionally route them through String(...) instead of letting
  // Buffer.from(undefined/null/symbol) throw surprising native errors.
  let text;
  try {
    text = String(key);
  } catch (err) {
    throw new RedisSlotError('Unable to convert Redis key to bytes.', {
      code: 'REDIS_SLOT_INVALID_KEY',
      keyType,
      detail: err?.message || String(err),
    });
  }

  const buf = Buffer.from(text, opts.encoding);
  assertKeySize(buf, opts, keyType);
  return buf;
}

function crc16Buffer(buf) {
  let crc = 0x0000;

  for (let i = 0; i < buf.length; i++) {
    crc = ((crc << 8) ^ TABLE[((crc >> 8) ^ buf[i]) & 0xff]) & 0xffff;
  }

  return crc;
}

function hashTagRange(buf) {
  let start = -1;

  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === LEFT_BRACE) {
      start = i;
      break;
    }
  }

  if (start === -1) {
    return { start: -1, end: -1, valid: false };
  }

  for (let i = start + 1; i < buf.length; i++) {
    if (buf[i] === RIGHT_BRACE) {
      // Redis Cluster rule:
      // Empty hash tags are ignored and the full key is hashed.
      if (i === start + 1) {
        return { start, end: i, valid: false };
      }
      return { start, end: i, valid: true };
    }
  }

  return { start, end: -1, valid: false };
}

/**
 * Calculates the CRC16/XMODEM checksum of a Redis key or byte view.
 *
 * @param {string|Buffer|Uint8Array|ArrayBuffer|DataView|unknown} key
 * @param {object} [options]
 * @returns {number}
 */
export function crc16(key, options = undefined) {
  return crc16Buffer(toKeyBuffer(key, options));
}

/**
 * Returns the byte range Redis Cluster will hash.
 *
 * This returns a Buffer view. For Buffer and typed-array inputs this avoids
 * copying the key bytes. For string inputs the string must first be encoded.
 *
 * @param {string|Buffer|Uint8Array|ArrayBuffer|DataView|unknown} key
 * @param {object} [options]
 * @returns {Buffer}
 */
export function keyHashBytes(key, options = undefined) {
  const buf = toKeyBuffer(key, options);
  const tag = hashTagRange(buf);

  if (tag.valid) return buf.subarray(tag.start + 1, tag.end);
  return buf;
}

/**
 * Extracts the valid Redis Cluster hash tag as bytes, or null if no valid
 * non-empty hash tag exists.
 *
 * @param {string|Buffer|Uint8Array|ArrayBuffer|DataView|unknown} key
 * @param {object} [options]
 * @returns {Buffer|null}
 */
export function extractHashTag(key, options = undefined) {
  const buf = toKeyBuffer(key, options);
  const tag = hashTagRange(buf);

  if (!tag.valid) return null;
  return buf.subarray(tag.start + 1, tag.end);
}

/**
 * Calculates the Redis Cluster slot for a key.
 *
 * @param {string|Buffer|Uint8Array|ArrayBuffer|DataView|unknown} key
 * @param {object} [options]
 * @returns {number}
 */
export function calculateSlot(key, options = undefined) {
  const bytes = keyHashBytes(key, options);
  return crc16Buffer(bytes) & REDIS_CLUSTER_SLOT_MASK;
}

/**
 * Calculates slots for a list of keys.
 *
 * @param {Array<unknown>} keys
 * @param {object} [options]
 * @returns {number[]}
 */
export function calculateSlots(keys, options = undefined) {
  if (!Array.isArray(keys)) {
    throw new RedisSlotError('calculateSlots(keys) expects an array.', {
      code: 'REDIS_SLOT_INVALID_KEY',
      keyType: keyTypeOf(keys),
    });
  }

  const out = new Array(keys.length);
  for (let i = 0; i < keys.length; i++) {
    out[i] = calculateSlot(keys[i], options);
  }
  return out;
}

/**
 * Returns true when all keys hash to the same Redis Cluster slot.
 *
 * Empty arrays return false because they cannot be routed.
 *
 * @param {Array<unknown>} keys
 * @param {object} [options]
 * @returns {boolean}
 */
export function sameSlot(keys, options = undefined) {
  if (!Array.isArray(keys) || keys.length === 0) return false;
  if (keys.length === 1) return true;

  const first = calculateSlot(keys[0], options);
  for (let i = 1; i < keys.length; i++) {
    if (calculateSlot(keys[i], options) !== first) return false;
  }

  return true;
}

/**
 * Asserts all keys belong to the same slot and returns that slot.
 *
 * @param {Array<unknown>} keys
 * @param {object} [options]
 * @returns {number}
 */
export function assertSameSlot(keys, options = undefined) {
  if (!Array.isArray(keys) || keys.length === 0) {
    throw new RedisSlotError('At least one Redis key is required for slot validation.', {
      code: 'REDIS_SLOT_EMPTY_KEYS',
      keyType: keyTypeOf(keys),
    });
  }

  const first = calculateSlot(keys[0], options);

  for (let i = 1; i < keys.length; i++) {
    const actual = calculateSlot(keys[i], options);
    if (actual !== first) {
      throw new RedisSlotError('Redis Cluster keys do not hash to the same slot.', {
        code: 'REDIS_SLOT_CROSS_SLOT',
        expectedSlot: first,
        actualSlot: actual,
        keyIndex: i,
        detail: {
          firstKey: keys[0],
          conflictingKey: keys[i],
        },
      });
    }
  }

  return first;
}

/**
 * Groups keys by Redis Cluster slot.
 *
 * @param {Array<unknown>} keys
 * @param {object} [options]
 * @returns {Map<number, unknown[]>}
 */
export function groupBySlot(keys, options = undefined) {
  if (!Array.isArray(keys)) {
    throw new RedisSlotError('groupBySlot(keys) expects an array.', {
      code: 'REDIS_SLOT_INVALID_KEY',
      keyType: keyTypeOf(keys),
    });
  }

  const grouped = new Map();

  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const slot = calculateSlot(key, options);
    const list = grouped.get(slot);

    if (list) list.push(key);
    else grouped.set(slot, [key]);
  }

  return grouped;
}

export function isValidSlot(slot) {
  return Number.isInteger(slot) && slot >= 0 && slot < REDIS_CLUSTER_SLOTS;
}

export function slotRange(slot) {
  if (!isValidSlot(slot)) {
    throw new RedisSlotError(`Invalid Redis Cluster slot: ${slot}.`, {
      code: 'REDIS_SLOT_INVALID_KEY',
      slot,
    });
  }

  return { start: slot, end: slot };
}

/**
 * Opt-in diagnostic helper. This intentionally allocates an object, and is not
 * used by calculateSlot().
 *
 * @param {unknown} key
 * @param {object} [options]
 * @returns {object}
 */
export function slotInfo(key, options = undefined) {
  const opts = normalizeOptions(options);
  const buf = toKeyBuffer(key, opts);
  const tag = hashTagRange(buf);
  const hashBytes = tag.valid ? buf.subarray(tag.start + 1, tag.end) : buf;
  const crc = crc16Buffer(hashBytes);
  const slot = crc & REDIS_CLUSTER_SLOT_MASK;

  return {
    key,
    slot,
    crc,
    hasHashTag: tag.valid,
    tag: tag.valid ? hashBytes.toString(opts.encoding) : null,
    tagStart: tag.valid ? tag.start : -1,
    tagEnd: tag.valid ? tag.end : -1,
    keyBytes: buf.length,
    hashBytes: hashBytes.length,
  };
}

export function crc16Contract() {
  return Object.freeze({
    polynomial: '0x1021',
    polynomialValue: REDIS_CLUSTER_CRC16_POLYNOMIAL,
    slots: REDIS_CLUSTER_SLOTS,
    slotMask: REDIS_CLUSTER_SLOT_MASK,
    algorithm: REDIS_CLUSTER_CRC16_ALGORITHM,
    knownVectors: Object.freeze({
      crc16_123456789: 0x31c3,
      sameHashTagUser1000: Object.freeze([
        '{user1000}.following',
        '{user1000}.followers',
      ]),
      wholeKeyEmptyTag: 'foo{}{bar}',
      nestedLookingTagHashes: Object.freeze({
        key: 'foo{{bar}}zap',
        tag: '{bar',
      }),
      firstValidTagWins: Object.freeze({
        key: 'foo{bar}{zap}',
        tag: 'bar',
      }),
    }),
  });
}

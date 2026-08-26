'use strict';

import { createHash, timingSafeEqual } from 'node:crypto';
import { CacheCorruptionError, CacheSerializationError } from '../errors.js';

const MAGIC = Buffer.from('RNCE');
const VERSION = 2;
const FLAG_CHECKSUM = 0x01;
const FIXED_HEADER = 36; // magic4 + version1 + flags1 + codec1 + codecVersion1 + 8*3 + payloadLength4
const CHECKSUM_BYTES = 8;
const LEGACY_MARKER = 0xEE;

function uint64(value) {
  const n = Number(value || 0);
  if (!Number.isFinite(n) || n <= 0) return 0n;
  return BigInt(Math.min(Number.MAX_SAFE_INTEGER, Math.trunc(n)));
}

function checksum(payload) {
  return createHash('sha256').update(payload).digest().subarray(0, CHECKSUM_BYTES);
}

export class CacheEnvelope {
  static encode({ payload, codecId, codecVersion = 1, writtenAt = Date.now(), freshUntil = 0, staleUntil = 0, checksum: withChecksum = false }) {
    const bytes = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
    const flags = withChecksum ? FLAG_CHECKSUM : 0;
    const headerSize = FIXED_HEADER + (withChecksum ? CHECKSUM_BYTES : 0);
    const out = Buffer.allocUnsafe(headerSize + bytes.length);
    MAGIC.copy(out, 0);
    out[4] = VERSION;
    out[5] = flags;
    out[6] = Number(codecId) & 0xff;
    out[7] = Number(codecVersion) & 0xff;
    out.writeBigUInt64BE(uint64(writtenAt), 8);
    out.writeBigUInt64BE(uint64(freshUntil), 16);
    out.writeBigUInt64BE(uint64(staleUntil), 24);
    out.writeUInt32BE(bytes.length, 32);
    if (withChecksum) checksum(bytes).copy(out, FIXED_HEADER);
    bytes.copy(out, headerSize);
    return out;
  }

  static decode(value, options = {}) {
    if (!Buffer.isBuffer(value)) return null;
    if (value.length >= 4 && value.subarray(0, 4).equals(MAGIC)) return this._decodeV2(value, options);
    if (value.length >= 10 && value[0] === LEGACY_MARKER) return this.decodeLegacy(value);
    return null;
  }

  static _decodeV2(value, options) {
    if (value.length < FIXED_HEADER) throw new CacheCorruptionError('Cache envelope is truncated.', { code: 'CACHE_ENVELOPE_TRUNCATED' });
    const version = value[4];
    if (version !== VERSION) {
      throw new CacheSerializationError(`Unsupported cache envelope version [${version}].`, {
        code: 'CACHE_ENVELOPE_VERSION_UNSUPPORTED',
        details: { version },
      });
    }
    const flags = value[5];
    const codecId = value[6];
    const codecVersion = value[7];
    const writtenAt = Number(value.readBigUInt64BE(8));
    const freshUntil = Number(value.readBigUInt64BE(16));
    const staleUntil = Number(value.readBigUInt64BE(24));
    const payloadLength = value.readUInt32BE(32);
    const hasChecksum = (flags & FLAG_CHECKSUM) !== 0;
    const headerSize = FIXED_HEADER + (hasChecksum ? CHECKSUM_BYTES : 0);
    if (payloadLength !== value.length - headerSize) {
      throw new CacheCorruptionError('Cache envelope payload length does not match the encoded length.', {
        code: 'CACHE_ENVELOPE_LENGTH_MISMATCH',
        details: { payloadLength, actual: value.length - headerSize },
      });
    }
    const payload = value.subarray(headerSize);
    if (hasChecksum && options.verifyChecksum !== false) {
      const expected = value.subarray(FIXED_HEADER, FIXED_HEADER + CHECKSUM_BYTES);
      const actual = checksum(payload);
      if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
        throw new CacheCorruptionError('Cache envelope checksum validation failed.', { code: 'CACHE_ENVELOPE_CHECKSUM_FAILED' });
      }
    }
    return { version, flags, codecId, codecVersion, writtenAt, freshUntil, staleUntil, expiryMs: freshUntil, payload, legacy: false };
  }

  static encodeLegacy(payload, expiryMs) {
    const bytes = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
    const out = Buffer.allocUnsafe(10 + bytes.length);
    out[0] = LEGACY_MARKER;
    out[1] = 0;
    out.writeBigUInt64BE(uint64(expiryMs), 2);
    bytes.copy(out, 10);
    return out;
  }

  static decodeLegacy(value) {
    if (!Buffer.isBuffer(value) || value.length < 10 || value[0] !== LEGACY_MARKER) return null;
    const expiryMs = Number(value.readBigUInt64BE(2));
    return {
      version: 1,
      flags: value[1],
      codecId: 0,
      codecVersion: 1,
      writtenAt: 0,
      freshUntil: expiryMs,
      staleUntil: expiryMs,
      expiryMs,
      payload: value.subarray(10),
      legacy: true,
    };
  }

  static isEnvelope(value) {
    return Buffer.isBuffer(value) && ((value.length >= 4 && value.subarray(0, 4).equals(MAGIC)) || value[0] === LEGACY_MARKER);
  }
}

export const CACHE_ENVELOPE_MAGIC = MAGIC;
export const CACHE_ENVELOPE_VERSION = VERSION;
export default CacheEnvelope;

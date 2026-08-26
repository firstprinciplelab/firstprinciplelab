'use strict';

import BSON from '#bson';
import { RawMongoConfigurationError } from '../errors.js';

const PROBE_KEY = '__rawmongo_bson_probe__';
const PROBE_VALUE = 731_911;
const VALID_ELEMENT_TYPES = new Set([
  0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09,
  0x0a, 0x0b, 0x0c, 0x0d, 0x0e, 0x0f, 0x10, 0x11, 0x12,
  0x13, 0x7f, 0xff,
]);
const inspections = new WeakMap();

function byteView(value) {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) {
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  }
  return null;
}

/**
 * Verifies that a codec emits and consumes real binary BSON rather than a JSON
 * test envelope. The probe is cached per codec object and runs only once.
 */
export function inspectBsonCodec(codec = BSON) {
  if (codec && (typeof codec === 'object' || typeof codec === 'function')) {
    const cached = inspections.get(codec);
    if (cached) return cached;
  }

  let result;
  try {
    if (!codec || typeof codec.serialize !== 'function' || typeof codec.deserialize !== 'function') {
      result = Object.freeze({ ok: false, reason: 'serialize/deserialize functions are missing' });
    } else {
      const bytes = byteView(codec.serialize({ [PROBE_KEY]: PROBE_VALUE }));
      if (!bytes || bytes.length < 8) {
        result = Object.freeze({ ok: false, reason: 'serialize() did not return a valid BSON byte view' });
      } else {
        const declaredLength = bytes.readInt32LE(0);
        const firstType = bytes[4];
        if (declaredLength !== bytes.length) {
          result = Object.freeze({ ok: false, reason: 'BSON length prefix does not match the encoded byte length', declaredLength, actualLength: bytes.length });
        } else if (bytes[bytes.length - 1] !== 0) {
          result = Object.freeze({ ok: false, reason: 'BSON document is missing its terminal null byte' });
        } else if (!VALID_ELEMENT_TYPES.has(firstType)) {
          result = Object.freeze({
            ok: false,
            reason: firstType === 0x7b
              ? 'serialize() emitted a JSON object envelope instead of BSON'
              : `serialize() emitted an invalid first BSON element type 0x${firstType.toString(16)}`,
            firstType,
          });
        } else {
          const decoded = codec.deserialize(bytes);
          if (!decoded || decoded[PROBE_KEY] !== PROBE_VALUE) {
            result = Object.freeze({ ok: false, reason: 'BSON round-trip probe did not preserve its value' });
          } else {
            result = Object.freeze({ ok: true, declaredLength, firstType });
          }
        }
      }
    }
  } catch (error) {
    result = Object.freeze({ ok: false, reason: error?.message || String(error), cause: error });
  }

  if (codec && (typeof codec === 'object' || typeof codec === 'function')) inspections.set(codec, result);
  return result;
}

export function assertBinaryBsonCodec(codec = BSON) {
  const inspection = inspectBsonCodec(codec);
  if (inspection.ok) return codec;

  throw new RawMongoConfigurationError(
    'RawMongo resolved a non-binary or test-only BSON codec. Live MongoDB OP_MSG traffic requires the RawNode BSON module. ' +
    'Do not deploy test-support/bson.js; remove the nested RawMongo workspace package or install the RawNode integration overlay at the framework root.',
    {
      phase: 'configuration',
      details: {
        reason: inspection.reason,
        expectedAlias: '#bson -> ./src/bson/index.js',
        forbiddenAlias: '#bson -> ./test-support/bson.js',
      },
      cause: inspection.cause,
    },
  );
}

export default assertBinaryBsonCodec;

'use strict';

const { BSONOffsetError } = require('../../error');
const { NumberUtils } = require('../../utils/number-utils');

const BSONElementType = Object.freeze({
  double: 1, string: 2, object: 3, array: 4, binData: 5, undefined: 6,
  objectId: 7, bool: 8, date: 9, null: 10, regex: 11, dbPointer: 12,
  javascript: 13, symbol: 14, javascriptWithScope: 15, int: 16,
  timestamp: 17, long: 18, decimal: 19, minKey: 255, maxKey: 127,
});

function requireRange(bytes, offset, length, end, message) {
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || length < 0 || offset < 0 || offset + length > end) {
    throw new BSONOffsetError(message, offset);
  }
}

function getSize(bytes, offset, end) {
  requireRange(bytes, offset, 4, end, 'BSON size is truncated');
  try {
    return NumberUtils.getNonnegativeInt32LE(bytes, offset);
  } catch (cause) {
    throw new BSONOffsetError('BSON size cannot be negative', offset, { cause });
  }
}

function findNull(bytes, offset, end) {
  let cursor = offset;
  while (cursor < end && bytes[cursor] !== 0) cursor++;
  if (cursor >= end) throw new BSONOffsetError('Null terminator not found', offset);
  return cursor;
}

function parseToElements(bytes, startOffset = 0, options = {}) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('parseToElements requires a Uint8Array or Buffer');
  if (!Number.isSafeInteger(startOffset) || startOffset < 0) {
    throw new BSONOffsetError('startOffset must be a non-negative safe integer', startOffset);
  }
  if (bytes.byteLength - startOffset < 5) {
    throw new BSONOffsetError(`Input must be at least 5 bytes, got ${bytes.byteLength - startOffset} bytes`, startOffset);
  }

  const documentSize = getSize(bytes, startOffset, bytes.byteLength);
  if (documentSize < 5 || documentSize > bytes.byteLength - startOffset) {
    throw new BSONOffsetError(
      `Parsed documentSize (${documentSize} bytes) does not fit input (${bytes.byteLength - startOffset} bytes)`,
      startOffset
    );
  }
  const documentEnd = startOffset + documentSize;
  const valueEnd = documentEnd - 1;
  if (bytes[valueEnd] !== 0) throw new BSONOffsetError('BSON documents must end in 0x00', valueEnd);

  const elements = [];
  let offset = startOffset + 4;
  let work = 0;
  const maxElements = Number.isSafeInteger(options.maxElements) ? options.maxElements : Number.POSITIVE_INFINITY;

  while (offset < documentEnd) {
    const typeOffset = offset;
    const type = bytes[offset++];
    if (type === 0) {
      if (offset !== documentEnd) throw new BSONOffsetError('Invalid 0x00 type byte', typeOffset);
      return elements;
    }
    if (++work > maxElements) throw new BSONOffsetError('Maximum BSON element count exceeded', typeOffset);

    const nameOffset = offset;
    const nameEnd = findNull(bytes, offset, valueEnd);
    const nameLength = nameEnd - nameOffset;
    offset = nameEnd + 1;
    const valueOffset = offset;
    let length;

    switch (type) {
      case BSONElementType.double:
      case BSONElementType.long:
      case BSONElementType.date:
      case BSONElementType.timestamp:
        length = 8; break;
      case BSONElementType.int:
        length = 4; break;
      case BSONElementType.objectId:
        length = 12; break;
      case BSONElementType.decimal:
        length = 16; break;
      case BSONElementType.bool:
        length = 1; break;
      case BSONElementType.null:
      case BSONElementType.undefined:
      case BSONElementType.maxKey:
      case BSONElementType.minKey:
        length = 0; break;
      case BSONElementType.regex: {
        const patternEnd = findNull(bytes, offset, valueEnd);
        const optionsEnd = findNull(bytes, patternEnd + 1, valueEnd);
        length = optionsEnd + 1 - offset;
        break;
      }
      case BSONElementType.object:
      case BSONElementType.array:
      case BSONElementType.javascriptWithScope:
        length = getSize(bytes, offset, valueEnd);
        break;
      case BSONElementType.string:
      case BSONElementType.javascript:
      case BSONElementType.symbol:
        length = getSize(bytes, offset, valueEnd) + 4;
        break;
      case BSONElementType.binData:
        length = getSize(bytes, offset, valueEnd) + 5;
        break;
      case BSONElementType.dbPointer:
        length = getSize(bytes, offset, valueEnd) + 4 + 12;
        break;
      default:
        throw new BSONOffsetError(`Invalid 0x${type.toString(16).padStart(2, '0')} type byte`, typeOffset);
    }

    requireRange(bytes, valueOffset, length, valueEnd, 'BSON element extends beyond its document');
    elements.push([type, nameOffset, nameLength, valueOffset, length]);
    offset += length;
  }

  throw new BSONOffsetError('BSON document is missing its terminating 0x00', documentEnd);
}

module.exports = { parseToElements, BSONElementType };

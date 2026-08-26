const { BSONOffsetError } = require('../../error');
const { NumberUtils } = require('../../utils/number-utils');

/**
 * BSON element type constants.
 * (Note: In the TypeScript version these were defined as a const enum.)
 */
const BSONElementType = {
  double: 1,
  string: 2,
  object: 3,
  array: 4,
  binData: 5,
  undefined: 6,
  objectId: 7,
  bool: 8,
  date: 9,
  null: 10,
  regex: 11,
  dbPointer: 12,
  javascript: 13,
  symbol: 14,
  javascriptWithScope: 15,
  int: 16,
  timestamp: 17,
  long: 18,
  decimal: 19,
  minKey: 255,
  maxKey: 127
};

/**
 * Attempts to read a nonnegative 32-bit little-endian integer at the given offset.
 * Throws a BSONOffsetError if a negative value is encountered.
 */
function getSize(source, offset) {
  try {
    return NumberUtils.getNonnegativeInt32LE(source, offset);
  } catch (cause) {
    throw new BSONOffsetError('BSON size cannot be negative', offset, { cause });
  }
}

/**
 * Finds the offset of the next null terminator (0x00) in the provided bytes,
 * starting at the given offset.
 * If the document's terminating null is reached, throws a BSONOffsetError.
 */
function findNull(bytes, offset) {
  let nullTerminatorOffset = offset;
  while (bytes[nullTerminatorOffset] !== 0x00) {
    nullTerminatorOffset++;
  }
  if (nullTerminatorOffset === bytes.length - 1) {
    throw new BSONOffsetError('Null terminator not found', offset);
  }
  return nullTerminatorOffset;
}

/**
 * Parses the given BSON document bytes and returns an iterable (array)
 * of elements. Each element is represented as a 5‑item array:
 *
 * [ type, nameOffset, nameLength, offset, length ]
 *
 * @param {Uint8Array} bytes - The BSON document bytes.
 * @param {number|null} [startOffset=0] - The offset at which to start parsing.
 * @returns {Iterable<Array<number>>} An array of BSON element descriptors.
 */
function parseToElements(bytes, startOffset = 0) {
  if (bytes.length < 5) {
    throw new BSONOffsetError(
      `Input must be at least 5 bytes, got ${bytes.length} bytes`,
      startOffset
    );
  }

  const documentSize = getSize(bytes, startOffset);

  if (documentSize > bytes.length - startOffset) {
    throw new BSONOffsetError(
      `Parsed documentSize (${documentSize} bytes) does not match input length (${bytes.length} bytes)`,
      startOffset
    );
  }

  if (bytes[startOffset + documentSize - 1] !== 0x00) {
    throw new BSONOffsetError('BSON documents must end in 0x00', startOffset + documentSize);
  }

  const elements = [];
  let offset = startOffset + 4; // Skip document size

  while (offset <= documentSize + startOffset) {
    const type = bytes[offset];
    offset++;

    if (type === 0) {
      if (offset - startOffset !== documentSize) {
        throw new BSONOffsetError(`Invalid 0x00 type byte`, offset);
      }
      break;
    }

    const nameOffset = offset;
    const nameLength = findNull(bytes, offset) - nameOffset;
    offset += nameLength + 1; // Skip key and null terminator

    let length;

    if (
      type === BSONElementType.double ||
      type === BSONElementType.long ||
      type === BSONElementType.date ||
      type === BSONElementType.timestamp
    ) {
      length = 8;
    } else if (type === BSONElementType.int) {
      length = 4;
    } else if (type === BSONElementType.objectId) {
      length = 12;
    } else if (type === BSONElementType.decimal) {
      length = 16;
    } else if (type === BSONElementType.bool) {
      length = 1;
    } else if (
      type === BSONElementType.null ||
      type === BSONElementType.undefined ||
      type === BSONElementType.maxKey ||
      type === BSONElementType.minKey
    ) {
      length = 0;
    } else if (type === BSONElementType.regex) {
      // For regex, find the null terminator after the options string.
      length = findNull(bytes, findNull(bytes, offset) + 1) + 1 - offset;
    } else if (
      type === BSONElementType.object ||
      type === BSONElementType.array ||
      type === BSONElementType.javascriptWithScope
    ) {
      length = getSize(bytes, offset);
    } else if (
      type === BSONElementType.string ||
      type === BSONElementType.binData ||
      type === BSONElementType.dbPointer ||
      type === BSONElementType.javascript ||
      type === BSONElementType.symbol
    ) {
      length = getSize(bytes, offset) + 4;
      if (type === BSONElementType.binData) {
        length += 1;
      }
      if (type === BSONElementType.dbPointer) {
        length += 12;
      }
    } else {
      throw new BSONOffsetError(
        `Invalid 0x${type.toString(16).padStart(2, '0')} type byte`,
        offset
      );
    }

    if (length > documentSize) {
      throw new BSONOffsetError('value reports length larger than document', offset);
    }

    elements.push([type, nameOffset, nameLength, offset, length]);
    offset += length;
  }

  return elements;
}
module.exports = {parseToElements};

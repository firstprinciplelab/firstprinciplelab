'use strict';

const { Binary, UUID } = require('../binary');
const { Code } = require('../code');
const constants = require('../constants');
const { DBRef, isDBRefLike } = require('../db-ref');
const { Decimal128 } = require('../decimal128');
const { Double } = require('../double');
const { BSONError, BSONOffsetError } = require('../error');
const { Int32 } = require('../int-32');
const { Long } = require('../long');
const { MaxKey } = require('../max-key');
const { MinKey } = require('../min-key');
const { ObjectId } = require('../object-id');
const { BSONRegExp } = require('../regexp');
const { BSONSymbol } = require('../symbol');
const { Timestamp } = require('../timestamp');
const { ByteUtils } = require('../utils/byte-utils');
const { NumberUtils } = require('../utils/number-utils');
const { BsonBudget } = require('../enterprise/security/BsonBudget');
const { BSONDuplicateKeyError, BSONMalformedDocumentError } = require('../enterprise/errors');

const JS_INT_MAX_LONG = Long.fromNumber(constants.JS_INT_MAX);
const JS_INT_MIN_LONG = Long.fromNumber(constants.JS_INT_MIN);
const allowedDBRefKeys = /^\$ref$|^\$id$|^\$db$/;

function integerIndex(value, fallback = 0) {
  return Number.isSafeInteger(value) && value >= 0 ? value : fallback;
}

function malformed(message, offset, options = {}) {
  throw new BSONMalformedDocumentError(message, offset, options);
}

function requireBytes(frame, offset, length, message) {
  if (!Number.isSafeInteger(length) || length < 0 || offset < frame.start || offset + length > frame.valueEnd) {
    malformed(message, offset, { expected: length, actual: Math.max(0, frame.valueEnd - offset) });
  }
}

function readInt32(frame, offset, message = 'Unable to read BSON int32') {
  requireBytes(frame, offset, 4, message);
  return NumberUtils.getInt32LE(frame.buffer, offset);
}

function findNull(frame, offset, message) {
  let cursor = offset;
  while (cursor < frame.valueEnd && frame.buffer[cursor] !== 0) cursor++;
  if (cursor >= frame.valueEnd) malformed(message, offset);
  return cursor;
}

function normalizeValidation(options) {
  const validation = options.validation == null ? { utf8: true } : options.validation;
  const utf8 = validation.utf8;
  if (typeof utf8 === 'boolean') {
    return { global: true, setting: utf8, keys: null };
  }
  if (utf8 == null || typeof utf8 !== 'object' || Array.isArray(utf8)) {
    throw new BSONError('Invalid UTF-8 validation option');
  }
  const entries = Object.entries(utf8);
  if (entries.length === 0) throw new BSONError('UTF-8 validation setting cannot be empty');
  const setting = entries[0][1];
  if (typeof setting !== 'boolean' || !entries.every(([, value]) => value === setting)) {
    throw new BSONError('Invalid UTF-8 validation option - keys must be all true or all false');
  }
  return { global: false, setting, keys: new Set(entries.map(([key]) => key)) };
}

function createObject(isArray, prototypeMode) {
  if (isArray) return [];
  return prototypeMode === 'null' ? Object.create(null) : {};
}

function createFrame(buffer, start, options, isArray, depth, parentValueEnd, budget, onComplete) {
  if (start < 0 || start + 4 > parentValueEnd) malformed('Embedded BSON document is truncated', start);
  const size = NumberUtils.getInt32LE(buffer, start);
  if (size < 5) malformed(`bson size must be >= 5, is ${size}`, start);
  if (start + size > parentValueEnd) {
    malformed('Embedded BSON document exceeds its containing document', start, {
      expected: size,
      actual: parentValueEnd - start,
    });
  }
  if (buffer[start + size - 1] !== 0) malformed('BSON documents must end in 0x00', start + size - 1);
  budget.documentBytes(size, start);
  budget.depth(depth, '$');
  const validation = normalizeValidation(options);
  const security = options.__security || {};
  return {
    buffer,
    start,
    size,
    end: start + size,
    valueEnd: start + size - 1,
    index: start + 4,
    options,
    validation,
    isArray,
    arrayIndex: 0,
    object: createObject(isArray, security.objectPrototype),
    possibleDBRef: isArray ? false : null,
    duplicatePolicy: security.duplicateKeyPolicy || options.duplicateKeyPolicy || 'last-wins',
    canonicalArrays: security.canonicalArrays === true || options.canonicalArrays === true,
    seen: !isArray && (security.duplicateKeyPolicy === 'reject' || options.duplicateKeyPolicy === 'reject') ? new Set() : null,
    depth,
    budget,
    onComplete,
  };
}

function pathFor(frame, name) {
  return frame.isArray ? `$[${name}]` : `$.${String(name)}`;
}

function shouldValidate(frame, name) {
  const { global, setting, keys } = frame.validation;
  if (global || keys?.has(String(name))) return setting;
  return !setting;
}

function assign(frame, name, value) {
  const path = pathFor(frame, name);
  if (!frame.isArray) {
    if (frame.seen?.has(name)) throw new BSONDuplicateKeyError(name, { path });
    frame.seen?.add(name);
    if (frame.possibleDBRef !== false && String(name)[0] === '$') {
      frame.possibleDBRef = allowedDBRefKeys.test(String(name));
    }
  }
  if (name === '__proto__') {
    Object.defineProperty(frame.object, name, {
      value, writable: true, enumerable: true, configurable: true,
    });
  } else {
    frame.object[name] = value;
  }
}

function finalize(frame) {
  let value = frame.object;
  if (!frame.possibleDBRef) return value;
  if (isDBRefLike(value)) {
    const copy = Object.assign({}, value);
    delete copy.$ref;
    delete copy.$id;
    delete copy.$db;
    value = new DBRef(value.$ref, value.$id, value.$db, copy);
  }
  return value;
}

function childOptions(frame, validate, overrides = {}) {
  const options = { ...frame.options, ...overrides };
  if (!frame.validation.global) options.validation = { utf8: validate };
  return options;
}

function parseCStringValue(frame, offset, validate, message) {
  const end = findNull(frame, offset, message);
  return { value: ByteUtils.toUTF8(frame.buffer, offset, end, validate), next: end + 1 };
}

function deserializeObject(buffer, index, options = {}, isArray = false) {
  const runtime = options.__runtime || {};
  const budget = runtime.budget || new BsonBudget(options.limits || runtime.limits || {}, runtime.profile || options.profile || 'compat');
  const rootParentEnd = buffer.byteLength;
  const stack = [createFrame(buffer, index, options, isArray, 0, rootParentEnd, budget, null)];
  let rootResult;

  while (stack.length) {
    const frame = stack[stack.length - 1];
    if (frame.index >= frame.end) malformed('BSON document is missing a terminator', frame.index);
    const elementType = frame.buffer[frame.index++];

    if (elementType === 0) {
      if (frame.index !== frame.end) malformed('Invalid 0x00 type byte before document end', frame.index - 1);
      const completed = finalize(frame);
      stack.pop();
      if (frame.onComplete) frame.onComplete(completed);
      else rootResult = completed;
      continue;
    }

    const nameStart = frame.index;
    const nameEnd = findNull(frame, nameStart, 'Bad BSON Document: illegal CString');
    const rawName = ByteUtils.toUTF8(frame.buffer, nameStart, nameEnd, false);
    frame.index = nameEnd + 1;

    let name;
    if (frame.isArray) {
      const expected = String(frame.arrayIndex);
      if (frame.canonicalArrays && rawName !== expected) {
        malformed(`Non-canonical BSON array index, expected ${expected} but found ${rawName}`, nameStart);
      }
      name = frame.arrayIndex++;
      frame.budget.arrayItem(pathFor(frame, name));
    } else {
      name = rawName;
      frame.budget.key(pathFor(frame, name));
    }
    frame.budget.work(1, pathFor(frame, name));
    const validate = shouldValidate(frame, name);
    const optionsForValue = frame.options;
    const promoteValues = optionsForValue.promoteValues ?? true;
    const promoteLongs = optionsForValue.promoteLongs ?? true;
    const promoteBuffers = optionsForValue.promoteBuffers ?? false;
    const useBigInt64 = optionsForValue.useBigInt64 ?? false;
    const bsonRegExp = optionsForValue.bsonRegExp ?? false;
    const raw = optionsForValue.raw ?? false;
    const fieldsAsRaw = optionsForValue.fieldsAsRaw ?? null;

    if (useBigInt64 && (!promoteValues || !promoteLongs)) {
      throw new BSONError('Must either request bigint or Long for int64 deserialization');
    }

    let value;
    const offset = frame.index;

    switch (elementType) {
      case constants.BSON_DATA_STRING: {
        const stringSize = readInt32(frame, frame.index, 'Bad BSON string length');
        frame.index += 4;
        if (stringSize <= 0) malformed('bad string length in bson', offset);
        requireBytes(frame, frame.index, stringSize, 'bad string length in bson');
        if (frame.buffer[frame.index + stringSize - 1] !== 0) malformed('bad string length in bson', frame.index);
        frame.budget.stringBytes(stringSize - 1, pathFor(frame, name));
        value = ByteUtils.toUTF8(frame.buffer, frame.index, frame.index + stringSize - 1, validate);
        frame.index += stringSize;
        assign(frame, name, value);
        break;
      }

      case constants.BSON_DATA_OID: {
        requireBytes(frame, frame.index, 12, 'ObjectId is truncated');
        const bytes = ByteUtils.allocateUnsafe(12);
        bytes.set(frame.buffer.subarray(frame.index, frame.index + 12));
        frame.index += 12;
        assign(frame, name, new ObjectId(bytes));
        break;
      }

      case constants.BSON_DATA_INT: {
        requireBytes(frame, frame.index, 4, 'Int32 is truncated');
        const number = NumberUtils.getInt32LE(frame.buffer, frame.index);
        frame.index += 4;
        assign(frame, name, promoteValues === false ? new Int32(number) : number);
        break;
      }

      case constants.BSON_DATA_NUMBER: {
        requireBytes(frame, frame.index, 8, 'Double is truncated');
        const number = NumberUtils.getFloat64LE(frame.buffer, frame.index);
        frame.index += 8;
        assign(frame, name, promoteValues === false ? new Double(number) : number);
        break;
      }

      case constants.BSON_DATA_DATE: {
        requireBytes(frame, frame.index, 8, 'Date is truncated');
        const low = NumberUtils.getInt32LE(frame.buffer, frame.index);
        const high = NumberUtils.getInt32LE(frame.buffer, frame.index + 4);
        frame.index += 8;
        assign(frame, name, new Date(new Long(low, high).toNumber()));
        break;
      }

      case constants.BSON_DATA_BOOLEAN: {
        requireBytes(frame, frame.index, 1, 'Boolean is truncated');
        const byte = frame.buffer[frame.index++];
        if (byte !== 0 && byte !== 1) malformed('illegal boolean type value', frame.index - 1);
        assign(frame, name, byte === 1);
        break;
      }

      case constants.BSON_DATA_OBJECT:
      case constants.BSON_DATA_ARRAY: {
        const childSize = readInt32(frame, frame.index, 'Bad embedded document length');
        if (childSize < 5 || frame.index + childSize > frame.valueEnd) {
          malformed('bad embedded document length in bson', frame.index, {
            expected: childSize, actual: frame.valueEnd - frame.index,
          });
        }
        const childStart = frame.index;
        frame.index += childSize;
        const childIsArray = elementType === constants.BSON_DATA_ARRAY;

        if (!childIsArray && raw) {
          assign(frame, name, frame.buffer.subarray(childStart, childStart + childSize));
          break;
        }

        let overrides = {};
        if (childIsArray && fieldsAsRaw && fieldsAsRaw[name]) overrides = { raw: true };
        const options = childOptions(frame, validate, overrides);
        frame.budget.depth(frame.depth + 1, pathFor(frame, name));
        stack.push(createFrame(
          frame.buffer,
          childStart,
          options,
          childIsArray,
          frame.depth + 1,
          frame.valueEnd,
          frame.budget,
          (child) => assign(frame, name, child)
        ));
        break;
      }

      case constants.BSON_DATA_UNDEFINED:
        assign(frame, name, undefined);
        break;

      case constants.BSON_DATA_NULL:
        assign(frame, name, null);
        break;

      case constants.BSON_DATA_LONG: {
        requireBytes(frame, frame.index, 8, 'Int64 is truncated');
        if (useBigInt64) {
          value = NumberUtils.getBigInt64LE(frame.buffer, frame.index);
        } else {
          const low = NumberUtils.getInt32LE(frame.buffer, frame.index);
          const high = NumberUtils.getInt32LE(frame.buffer, frame.index + 4);
          const long = new Long(low, high);
          value = promoteLongs && promoteValues
            ? (long.lessThanOrEqual(JS_INT_MAX_LONG) && long.greaterThanOrEqual(JS_INT_MIN_LONG) ? long.toNumber() : long)
            : long;
        }
        frame.index += 8;
        assign(frame, name, value);
        break;
      }

      case constants.BSON_DATA_DECIMAL128: {
        requireBytes(frame, frame.index, 16, 'Decimal128 is truncated');
        const bytes = ByteUtils.allocateUnsafe(16);
        bytes.set(frame.buffer.subarray(frame.index, frame.index + 16));
        frame.index += 16;
        assign(frame, name, new Decimal128(bytes));
        break;
      }

      case constants.BSON_DATA_BINARY: {
        let binarySize = readInt32(frame, frame.index, 'Binary length is truncated');
        frame.index += 4;
        if (binarySize < 0) malformed('Negative binary type element size found', offset);
        requireBytes(frame, frame.index, 1, 'Binary subtype is truncated');
        const totalBinarySize = binarySize;
        const subtype = frame.buffer[frame.index++];
        if (subtype === Binary.SUBTYPE_BYTE_ARRAY) {
          const oldSize = readInt32(frame, frame.index, 'Subtype 0x02 length is truncated');
          frame.index += 4;
          if (oldSize < 0) malformed('Negative binary type element size found for subtype 0x02', frame.index - 4);
          if (oldSize !== totalBinarySize - 4) malformed('Binary type with subtype 0x02 contains inconsistent binary size', frame.index - 4);
          binarySize = oldSize;
        }
        frame.budget.binaryBytes(binarySize, pathFor(frame, name));
        requireBytes(frame, frame.index, binarySize, 'Binary value is truncated');
        const bytes = frame.buffer.subarray(frame.index, frame.index + binarySize);
        if (promoteBuffers && promoteValues) {
          value = ByteUtils.toLocalBufferType(bytes);
        } else {
          value = new Binary(bytes, subtype);
          if (subtype === constants.BSON_BINARY_SUBTYPE_UUID_NEW && UUID.isValid(value)) value = value.toUUID();
        }
        frame.index += binarySize;
        assign(frame, name, value);
        break;
      }

      case constants.BSON_DATA_REGEXP: {
        const sourceRead = parseCStringValue(frame, frame.index, false, 'Bad BSON Document: illegal RegExp source CString');
        frame.index = sourceRead.next;
        const optionsRead = parseCStringValue(frame, frame.index, false, 'Bad BSON Document: illegal RegExp options CString');
        frame.index = optionsRead.next;
        frame.budget.stringBytes(ByteUtils.utf8ByteLength(sourceRead.value) + ByteUtils.utf8ByteLength(optionsRead.value), pathFor(frame, name));
        if (bsonRegExp) {
          value = new BSONRegExp(sourceRead.value, optionsRead.value);
        } else {
          const flags = [];
          for (const option of optionsRead.value) {
            if (option === 'm') flags.push('m');
            else if (option === 's') flags.push('g');
            else if (option === 'i') flags.push('i');
          }
          value = new RegExp(sourceRead.value, flags.join(''));
        }
        assign(frame, name, value);
        break;
      }

      case constants.BSON_DATA_SYMBOL:
      case constants.BSON_DATA_CODE: {
        const stringSize = readInt32(frame, frame.index, 'String-like BSON value is truncated');
        frame.index += 4;
        if (stringSize <= 0) malformed('bad string length in bson', offset);
        requireBytes(frame, frame.index, stringSize, 'bad string length in bson');
        if (frame.buffer[frame.index + stringSize - 1] !== 0) malformed('bad string length in bson', frame.index);
        frame.budget.stringBytes(stringSize - 1, pathFor(frame, name));
        const text = ByteUtils.toUTF8(frame.buffer, frame.index, frame.index + stringSize - 1, validate);
        frame.index += stringSize;
        value = elementType === constants.BSON_DATA_SYMBOL
          ? (promoteValues ? text : new BSONSymbol(text))
          : new Code(text);
        assign(frame, name, value);
        break;
      }

      case constants.BSON_DATA_TIMESTAMP: {
        requireBytes(frame, frame.index, 8, 'Timestamp is truncated');
        value = new Timestamp({
          i: NumberUtils.getUint32LE(frame.buffer, frame.index),
          t: NumberUtils.getUint32LE(frame.buffer, frame.index + 4),
        });
        frame.index += 8;
        assign(frame, name, value);
        break;
      }

      case constants.BSON_DATA_MIN_KEY:
        assign(frame, name, new MinKey());
        break;

      case constants.BSON_DATA_MAX_KEY:
        assign(frame, name, new MaxKey());
        break;

      case constants.BSON_DATA_CODE_W_SCOPE: {
        const totalStart = frame.index;
        const totalSize = readInt32(frame, totalStart, 'code_w_scope total size is truncated');
        if (totalSize < 13 || totalStart + totalSize > frame.valueEnd) {
          malformed('code_w_scope total size is invalid', totalStart);
        }
        frame.index += 4;
        const stringSize = readInt32(frame, frame.index, 'code_w_scope string size is truncated');
        frame.index += 4;
        if (stringSize <= 0) malformed('bad string length in bson', frame.index - 4);
        requireBytes(frame, frame.index, stringSize, 'bad string length in bson');
        if (frame.buffer[frame.index + stringSize - 1] !== 0) malformed('bad string length in bson', frame.index);
        const source = ByteUtils.toUTF8(frame.buffer, frame.index, frame.index + stringSize - 1, validate);
        frame.budget.stringBytes(stringSize - 1, pathFor(frame, name));
        frame.index += stringSize;
        const scopeStart = frame.index;
        const scopeSize = readInt32(frame, scopeStart, 'code_w_scope scope is truncated');
        const expected = 4 + 4 + stringSize + scopeSize;
        if (totalSize !== expected) {
          malformed(totalSize < expected
            ? 'code_w_scope total size is too short, truncating scope'
            : 'code_w_scope total size is too long, clips outer document', totalStart, {
              expected, actual: totalSize,
            });
        }
        frame.index = totalStart + totalSize;
        frame.budget.depth(frame.depth + 1, `${pathFor(frame, name)}.$scope`);
        stack.push(createFrame(
          frame.buffer, scopeStart, childOptions(frame, validate), false,
          frame.depth + 1, frame.valueEnd, frame.budget,
          (scope) => assign(frame, name, new Code(source, scope))
        ));
        break;
      }

      case constants.BSON_DATA_DBPOINTER: {
        const stringSize = readInt32(frame, frame.index, 'DBPointer namespace size is truncated');
        frame.index += 4;
        if (stringSize <= 0) malformed('bad string length in bson', offset);
        requireBytes(frame, frame.index, stringSize + 12, 'DBPointer is truncated');
        if (frame.buffer[frame.index + stringSize - 1] !== 0) malformed('bad string length in bson', frame.index);
        const namespace = ByteUtils.toUTF8(frame.buffer, frame.index, frame.index + stringSize - 1, validate);
        frame.index += stringSize;
        const oidBytes = ByteUtils.allocateUnsafe(12);
        oidBytes.set(frame.buffer.subarray(frame.index, frame.index + 12));
        frame.index += 12;
        assign(frame, name, new DBRef(namespace, new ObjectId(oidBytes)));
        break;
      }

      default:
        malformed(`Detected unknown BSON type ${elementType.toString(16)} for fieldname "${String(name)}"`, frame.index - 1);
    }
  }

  return rootResult;
}

function internalDeserialize(buffer, options, isArray) {
  options = options == null ? {} : options;
  if (!(buffer instanceof Uint8Array)) throw new TypeError('deserialize requires a Uint8Array or Buffer');
  const index = integerIndex(options.index, 0);
  if (index + 4 > buffer.byteLength) malformed('BSON input is too short to contain a document size', index);
  const size = NumberUtils.getInt32LE(buffer, index);
  if (size < 5) malformed(`bson size must be >= 5, is ${size}`, index);
  const available = buffer.byteLength - index;
  if (options.allowObjectSmallerThanBufferSize) {
    if (available < size) malformed(`buffer length ${available} must be >= bson size ${size}`, index);
  } else if (available !== size) {
    malformed(`buffer length ${available} must === bson size ${size}`, index);
  }
  if (index + size > buffer.byteLength) malformed('BSON document exceeds input buffer', index);
  if (buffer[index + size - 1] !== 0) malformed("One object, sized correctly, with a spot for an EOO, but the EOO isn't 0x00", index + size - 1);
  return deserializeObject(buffer, index, options, isArray === true);
}

module.exports = { internalDeserialize, deserializeObject };

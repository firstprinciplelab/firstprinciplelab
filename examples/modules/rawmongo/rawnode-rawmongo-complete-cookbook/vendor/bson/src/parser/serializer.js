'use strict';

const { Binary, validateBinaryVector } = require('../binary');
const constants = require('../constants');
const { BSONError, BSONVersionError, BSONOffsetError } = require('../error');
const { Long } = require('../long');
const { ByteUtils } = require('../utils/byte-utils');
const { NumberUtils } = require('../utils/number-utils');
const { isDate, isMap, isRegExp, isUint8Array, isAnyArrayBuffer } = require('./utils');
const { BsonBudget } = require('../enterprise/security/BsonBudget');
const { readProperty } = require('../enterprise/security/AccessorPolicy');

const regexp = /\x00/;
const ignoreKeys = new Set(['$db', '$ref', '$id', '$clusterTime']);

function createState(buffer, startingIndex, runtime = {}) {
  if (!(buffer instanceof Uint8Array)) {
    throw new TypeError('serializeInto requires a Uint8Array or Buffer destination');
  }
  if (!Number.isSafeInteger(startingIndex) || startingIndex < 0) {
    throw new BSONOffsetError('Serialization index must be a non-negative safe integer', startingIndex);
  }
  return {
    buffer,
    index: startingIndex,
    grow: typeof runtime.grow === 'function' ? runtime.grow : null,
    budget: runtime.budget || new BsonBudget(runtime.limits || {}, runtime.profile || 'compat'),
    accessorPolicy: runtime.accessorPolicy || 'invoke',
    toBSONPolicy: runtime.toBSONPolicy || 'invoke',
    toBSONAllowlist: runtime.toBSONAllowlist || null,
    shapeCache: runtime.shapeCache || null,
    profile: runtime.profile || 'compat',
    onGrow: typeof runtime.onGrow === 'function' ? runtime.onGrow : null,
  };
}

function ensure(state, additional) {
  const required = state.index + additional;
  if (required <= state.buffer.byteLength) return;
  if (!state.grow) {
    throw new BSONOffsetError(
      `BSON serialization requires ${required} bytes but destination has ${state.buffer.byteLength}`,
      state.index
    );
  }
  const next = state.grow(required, state.buffer, state.index);
  if (!(next instanceof Uint8Array) || next.byteLength < required) {
    throw new BSONError('BSON grow callback must return a sufficiently large Uint8Array');
  }
  state.buffer = next;
  state.onGrow?.(next.byteLength);
}

function keyBytes(key) {
  return ByteUtils.utf8ByteLength(key);
}

function valuePath(parent, key, isArray) {
  if (!parent) return isArray ? `[${key}]` : String(key);
  return isArray ? `${parent}[${key}]` : `${parent}.${key}`;
}

function writeTypeAndKey(state, type, key) {
  const cached = state.shapeCache?.encodedKey?.(key) || null;
  const bytes = cached ? cached.byteLength : keyBytes(key);
  ensure(state, 1 + bytes + 1);
  state.buffer[state.index++] = type;
  if (cached) {
    state.buffer.set(cached, state.index);
    state.index += cached.byteLength;
  } else {
    state.index += ByteUtils.encodeUTF8Into(state.buffer, key, state.index);
  }
  state.buffer[state.index++] = 0;
}

function validateKey(key, checkKeys) {
  if (typeof key !== 'string' || ignoreKeys.has(key)) return;
  if (regexp.test(key)) throw new BSONError(`key ${key} must not contain null bytes`);
  if (!checkKeys) return;
  if (key[0] === '$') throw new BSONError(`key ${key} must not start with '$'`);
  if (key.includes('.')) throw new BSONError(`key ${key} must not contain '.'`);
}

function writeString(state, key, value, path) {
  const size = ByteUtils.utf8ByteLength(value);
  state.budget.stringBytes(size, path);
  writeTypeAndKey(state, constants.BSON_DATA_STRING, key);
  ensure(state, 4 + size + 1);
  NumberUtils.setInt32LE(state.buffer, state.index, size + 1);
  state.index += 4;
  state.index += ByteUtils.encodeUTF8Into(state.buffer, value, state.index);
  state.buffer[state.index++] = 0;
}

function writeNumber(state, key, value) {
  const isNegativeZero = Object.is(value, -0);
  const type = !isNegativeZero && Number.isSafeInteger(value) &&
    value <= constants.BSON_INT32_MAX && value >= constants.BSON_INT32_MIN
    ? constants.BSON_DATA_INT
    : constants.BSON_DATA_NUMBER;
  writeTypeAndKey(state, type, key);
  ensure(state, type === constants.BSON_DATA_INT ? 4 : 8);
  state.index += type === constants.BSON_DATA_INT
    ? NumberUtils.setInt32LE(state.buffer, state.index, value)
    : NumberUtils.setFloat64LE(state.buffer, state.index, value);
}

function writeBigInt(state, key, value) {
  writeTypeAndKey(state, constants.BSON_DATA_LONG, key);
  ensure(state, 8);
  state.index += NumberUtils.setBigInt64LE(state.buffer, state.index, value);
}

function writeNull(state, key) {
  writeTypeAndKey(state, constants.BSON_DATA_NULL, key);
}

function writeBoolean(state, key, value) {
  writeTypeAndKey(state, constants.BSON_DATA_BOOLEAN, key);
  ensure(state, 1);
  state.buffer[state.index++] = value ? 1 : 0;
}

function writeDate(state, key, value) {
  writeTypeAndKey(state, constants.BSON_DATA_DATE, key);
  ensure(state, 8);
  const date = Long.fromNumber(value.getTime());
  state.index += NumberUtils.setInt32LE(state.buffer, state.index, date.getLowBits());
  state.index += NumberUtils.setInt32LE(state.buffer, state.index, date.getHighBits());
}

function writeRegExp(state, key, value, path) {
  if (value.source && regexp.test(value.source)) {
    throw new BSONError(`value ${value.source} must not contain null bytes`);
  }
  const sourceBytes = ByteUtils.utf8ByteLength(value.source);
  const optionBytes = (value.ignoreCase ? 1 : 0) + (value.global ? 1 : 0) + (value.multiline ? 1 : 0);
  state.budget.stringBytes(sourceBytes + optionBytes, path);
  writeTypeAndKey(state, constants.BSON_DATA_REGEXP, key);
  ensure(state, sourceBytes + 1 + optionBytes + 1);
  state.index += ByteUtils.encodeUTF8Into(state.buffer, value.source, state.index);
  state.buffer[state.index++] = 0;
  if (value.ignoreCase) state.buffer[state.index++] = 0x69;
  if (value.global) state.buffer[state.index++] = 0x73;
  if (value.multiline) state.buffer[state.index++] = 0x6d;
  state.buffer[state.index++] = 0;
}

function writeBSONRegExp(state, key, value, path) {
  if (regexp.test(value.pattern)) throw new BSONError(`pattern ${value.pattern} must not contain null bytes`);
  const options = value.options.split('').sort().join('');
  const bytes = ByteUtils.utf8ByteLength(value.pattern) + ByteUtils.utf8ByteLength(options);
  state.budget.stringBytes(bytes, path);
  writeTypeAndKey(state, constants.BSON_DATA_REGEXP, key);
  ensure(state, bytes + 2);
  state.index += ByteUtils.encodeUTF8Into(state.buffer, value.pattern, state.index);
  state.buffer[state.index++] = 0;
  state.index += ByteUtils.encodeUTF8Into(state.buffer, options, state.index);
  state.buffer[state.index++] = 0;
}

function writeObjectId(state, key, value) {
  writeTypeAndKey(state, constants.BSON_DATA_OID, key);
  ensure(state, 12);
  state.index += value.serializeInto(state.buffer, state.index);
}

function writeRawBuffer(state, key, value, path) {
  const size = value.length;
  state.budget.binaryBytes(size, path);
  writeTypeAndKey(state, constants.BSON_DATA_BINARY, key);
  ensure(state, 4 + 1 + size);
  state.index += NumberUtils.setInt32LE(state.buffer, state.index, size);
  state.buffer[state.index++] = constants.BSON_BINARY_SUBTYPE_DEFAULT;
  if (size <= 16) {
    for (let i = 0; i < size; i++) state.buffer[state.index + i] = value[i];
  } else {
    state.buffer.set(value, state.index);
  }
  state.index += size;
}

function writeDecimal128(state, key, value) {
  writeTypeAndKey(state, constants.BSON_DATA_DECIMAL128, key);
  ensure(state, 16);
  state.buffer.set(value.bytes, state.index);
  state.index += 16;
}

function writeLong(state, key, value) {
  writeTypeAndKey(
    state,
    value._bsontype === 'Long' ? constants.BSON_DATA_LONG : constants.BSON_DATA_TIMESTAMP,
    key
  );
  ensure(state, 8);
  state.index += NumberUtils.setInt32LE(state.buffer, state.index, value.getLowBits());
  state.index += NumberUtils.setInt32LE(state.buffer, state.index, value.getHighBits());
}

function writeInt32(state, key, value) {
  writeTypeAndKey(state, constants.BSON_DATA_INT, key);
  ensure(state, 4);
  state.index += NumberUtils.setInt32LE(state.buffer, state.index, value.valueOf());
}

function writeDouble(state, key, value) {
  writeTypeAndKey(state, constants.BSON_DATA_NUMBER, key);
  ensure(state, 8);
  state.index += NumberUtils.setFloat64LE(state.buffer, state.index, value.value);
}

function writeFunction(state, key, value, path) {
  const source = value.toString();
  const bytes = ByteUtils.utf8ByteLength(source);
  state.budget.stringBytes(bytes, path);
  writeTypeAndKey(state, constants.BSON_DATA_CODE, key);
  ensure(state, 4 + bytes + 1);
  NumberUtils.setInt32LE(state.buffer, state.index, bytes + 1);
  state.index += 4;
  state.index += ByteUtils.encodeUTF8Into(state.buffer, source, state.index);
  state.buffer[state.index++] = 0;
}

function writeBinary(state, key, value, path) {
  let size = value.position;
  if (value.sub_type === Binary.SUBTYPE_BYTE_ARRAY) size += 4;
  state.budget.binaryBytes(value.position, path);
  writeTypeAndKey(state, constants.BSON_DATA_BINARY, key);
  ensure(state, 4 + 1 + size);
  state.index += NumberUtils.setInt32LE(state.buffer, state.index, size);
  state.buffer[state.index++] = value.sub_type;
  if (value.sub_type === Binary.SUBTYPE_BYTE_ARRAY) {
    state.index += NumberUtils.setInt32LE(state.buffer, state.index, value.position);
  }
  if (value.sub_type === Binary.SUBTYPE_VECTOR) validateBinaryVector(value);
  if (value.position <= 16) {
    for (let i = 0; i < value.position; i++) state.buffer[state.index + i] = value.buffer[i];
  } else {
    state.buffer.set(value.buffer.subarray(0, value.position), state.index);
  }
  state.index += value.position;
}

function writeSymbol(state, key, value, path) {
  const bytes = ByteUtils.utf8ByteLength(value.value);
  state.budget.stringBytes(bytes, path);
  writeTypeAndKey(state, constants.BSON_DATA_SYMBOL, key);
  ensure(state, 4 + bytes + 1);
  NumberUtils.setInt32LE(state.buffer, state.index, bytes + 1);
  state.index += 4;
  state.index += ByteUtils.encodeUTF8Into(state.buffer, value.value, state.index);
  state.buffer[state.index++] = 0;
}

function writeMinMax(state, key, value) {
  writeTypeAndKey(
    state,
    value === null ? constants.BSON_DATA_NULL :
      value._bsontype === 'MinKey' ? constants.BSON_DATA_MIN_KEY : constants.BSON_DATA_MAX_KEY,
    key
  );
}

function writeCodeWithoutScope(state, key, value, path) {
  const source = value.code.toString();
  const bytes = ByteUtils.utf8ByteLength(source);
  state.budget.stringBytes(bytes, path);
  writeTypeAndKey(state, constants.BSON_DATA_CODE, key);
  ensure(state, 4 + bytes + 1);
  NumberUtils.setInt32LE(state.buffer, state.index, bytes + 1);
  state.index += 4;
  state.index += ByteUtils.encodeUTF8Into(state.buffer, source, state.index);
  state.buffer[state.index++] = 0;
}

function dbRefDocument(value) {
  let output = { $ref: value.collection || value.namespace, $id: value.oid };
  if (value.db != null) output.$db = value.db;
  output = Object.assign(output, value.fields);
  return output;
}

function findPropertyDescriptor(value, key) {
  let current = value;
  while (current != null) {
    const descriptor = Object.getOwnPropertyDescriptor(current, key);
    if (descriptor) return descriptor;
    current = Object.getPrototypeOf(current);
  }
  return null;
}

function callableToBSON(state, value, path) {
  if (!value) return null;
  if (state.accessorPolicy === 'invoke') {
    const method = value.toBSON;
    return typeof method === 'function' ? method : null;
  }

  const descriptor = findPropertyDescriptor(value, 'toBSON');
  if (!descriptor) return null;
  if (!('value' in descriptor)) {
    if (state.accessorPolicy === 'skip') return null;
    const { BSONAccessorError } = require('../enterprise/errors');
    throw new BSONAccessorError('toBSON', { path: `${path}.toBSON` });
  }
  return typeof descriptor.value === 'function' ? descriptor.value : null;
}

function safeConstructor(value) {
  const prototype = Object.getPrototypeOf(value);
  const descriptor = prototype && Object.getOwnPropertyDescriptor(prototype, 'constructor');
  return descriptor && 'value' in descriptor ? descriptor.value : null;
}

function applyToBSON(state, value, path, method = callableToBSON(state, value, path)) {
  if (typeof method !== 'function') return value;
  if (state.toBSONPolicy === 'reject') {
    throw new BSONError(`toBSON() is not permitted by the active BSON profile at ${path}`);
  }
  if (state.toBSONPolicy === 'allowlist') {
    const allowed = state.toBSONAllowlist;
    const constructor = safeConstructor(value);
    const accepted = allowed instanceof Set
      ? (allowed.has(constructor) || allowed.has(constructor?.name))
      : Array.isArray(allowed)
        ? (allowed.includes(constructor) || allowed.includes(constructor?.name))
        : false;
    if (!accepted) {
      throw new BSONError(`toBSON() constructor is not allowlisted at ${path}`);
    }
  }
  return method.call(value);
}

function normalizeRoot(object, state) {
  if (object == null) return object;
  if (Array.isArray(object)) throw new BSONError('serialize does not support an array as the root input');
  if (typeof object !== 'object') throw new BSONError('serialize does not support non-object as the root input');
  if (object._bsontype && typeof object._bsontype === 'string') {
    throw new BSONError('BSON types cannot be serialized as a document');
  }
  if (isDate(object) || isRegExp(object) || isUint8Array(object) || isAnyArrayBuffer(object)) {
    throw new BSONError('date, regexp, typedarray, and arraybuffer cannot be BSON documents');
  }
  const rootToBSON = !isMap(object) ? callableToBSON(state, object, '$') : null;
  if (rootToBSON) {
    const transformed = applyToBSON(state, object, '$', rootToBSON);
    if (transformed == null || typeof transformed !== 'object') {
      throw new BSONError('toBSON function did not return an object');
    }
    return transformed;
  }
  return object;
}

function createFrame(value, start, depth, path, pathSet, onClose, shapeCache) {
  let kind;
  let keys = null;
  let iterator = null;
  if (Array.isArray(value)) kind = 'array';
  else if (value instanceof Map || isMap(value)) { kind = 'map'; iterator = value.entries(); }
  else { kind = 'object'; keys = shapeCache?.keysFor?.(value) || Object.keys(value); }

  return {
    value, kind, keys, iterator, cursor: 0, start, depth, path,
    pathValue: value, pathSet, onClose,
  };
}

function nextEntry(frame, accessorPolicy) {
  if (frame.kind === 'array') {
    if (frame.cursor >= frame.value.length) return null;
    const key = String(frame.cursor);
    const value = frame.value[frame.cursor++];
    return { key, value, isArray: true };
  }
  if (frame.kind === 'map') {
    const entry = frame.iterator.next();
    if (entry.done) return null;
    return { key: entry.value[0], value: entry.value[1], isArray: false };
  }
  if (frame.cursor >= frame.keys.length) return null;
  const key = frame.keys[frame.cursor++];
  const path = valuePath(frame.path, key, false);
  return { key, value: readProperty(frame.value, key, accessorPolicy, path), isArray: false };
}

function openContainer(state, stack, pathSet, value, type, key, depth, path, onClose) {
  if (pathSet.has(value)) throw new BSONError('Cannot convert circular structure to BSON');
  state.budget.depth(depth, path);
  writeTypeAndKey(state, type, key);
  const start = state.index;
  ensure(state, 4);
  state.index += 4;
  pathSet.add(value);
  stack.push(createFrame(value, start, depth, path, pathSet, onClose, state.shapeCache));
}

function writeValue(state, stack, frame, key, rawValue, options, pathSet, path) {
  let value = rawValue;
  const toBSON = callableToBSON(state, value, path);
  if (toBSON) value = applyToBSON(state, value, path, toBSON);
  const type = typeof value;

  if (value === undefined) {
    if (frame.kind === 'array' || options.ignoreUndefined === false) writeNull(state, key);
    return;
  }
  if (value === null) { writeNull(state, key); return; }
  if (type === 'string') { writeString(state, key, value, path); return; }
  if (type === 'number') { writeNumber(state, key, value); return; }
  if (type === 'bigint') { writeBigInt(state, key, value); return; }
  if (type === 'boolean') { writeBoolean(state, key, value); return; }
  if (type === 'function') {
    if (options.serializeFunctions) writeFunction(state, key, value, path);
    return;
  }
  if (type === 'symbol') return;

  if (type === 'object' && !value._bsontype) {
    if (value instanceof Date || isDate(value)) { writeDate(state, key, value); return; }
    if (value instanceof Uint8Array || isUint8Array(value)) { writeRawBuffer(state, key, value, path); return; }
    if (value instanceof RegExp || isRegExp(value)) { writeRegExp(state, key, value, path); return; }
    openContainer(
      state, stack, pathSet, value,
      Array.isArray(value) ? constants.BSON_DATA_ARRAY : constants.BSON_DATA_OBJECT,
      key, frame.depth + 1, path
    );
    return;
  }

  if (type !== 'object') return;
  if (value[constants.BSON_VERSION_SYMBOL] !== constants.BSON_MAJOR_VERSION) throw new BSONVersionError();

  switch (value._bsontype) {
    case 'ObjectId': writeObjectId(state, key, value); return;
    case 'Decimal128': writeDecimal128(state, key, value); return;
    case 'Long':
    case 'Timestamp': writeLong(state, key, value); return;
    case 'Double': writeDouble(state, key, value); return;
    case 'Int32': writeInt32(state, key, value); return;
    case 'Binary': writeBinary(state, key, value, path); return;
    case 'BSONSymbol': writeSymbol(state, key, value, path); return;
    case 'BSONRegExp': writeBSONRegExp(state, key, value, path); return;
    case 'MinKey':
    case 'MaxKey': writeMinMax(state, key, value); return;
    case 'DBRef': {
      const document = dbRefDocument(value);
      openContainer(state, stack, pathSet, document, constants.BSON_DATA_OBJECT, key, frame.depth + 1, path);
      return;
    }
    case 'Code': {
      if (value.scope && typeof value.scope === 'object') {
        const source = String(value.code);
        const bytes = ByteUtils.utf8ByteLength(source);
        state.budget.stringBytes(bytes, path);
        writeTypeAndKey(state, constants.BSON_DATA_CODE_W_SCOPE, key);
        ensure(state, 4 + 4 + bytes + 1);
        const totalOffset = state.index;
        state.index += 4;
        NumberUtils.setInt32LE(state.buffer, state.index, bytes + 1);
        state.index += 4;
        state.index += ByteUtils.encodeUTF8Into(state.buffer, source, state.index);
        state.buffer[state.index++] = 0;
        const scope = value.scope;
        if (pathSet.has(scope)) throw new BSONError('Cannot convert circular structure to BSON');
        const start = state.index;
        ensure(state, 4);
        state.index += 4;
        pathSet.add(scope);
        stack.push(createFrame(scope, start, frame.depth + 1, `${path}.$scope`, pathSet, (end) => {
          NumberUtils.setInt32LE(state.buffer, totalOffset, end - totalOffset);
        }, state.shapeCache));
      } else {
        writeCodeWithoutScope(state, key, value, path);
      }
      return;
    }
    default:
      throw new BSONError(`Unrecognized or invalid _bsontype: ${String(value._bsontype)}`);
  }
}

function serializeDocument(buffer, object, checkKeys, startingIndex, depth, serializeFunctions, ignoreUndefined, path, runtime = {}) {
  const state = createState(buffer, startingIndex, runtime);
  const normalized = normalizeRoot(object, state);
  if (normalized == null) {
    ensure(state, 5);
    NumberUtils.setInt32LE(state.buffer, state.index, 5);
    state.index += 4;
    state.buffer[state.index++] = 0;
    return { buffer: state.buffer, index: state.index };
  }

  const pathSet = path instanceof Set ? path : new Set();
  if (pathSet.has(normalized)) throw new BSONError('Cannot convert circular structure to BSON');
  pathSet.add(normalized);
  state.budget.depth(depth, '$');
  const rootStart = state.index;
  ensure(state, 4);
  state.index += 4;
  const stack = [createFrame(normalized, rootStart, depth, '$', pathSet, null, state.shapeCache)];
  const options = { checkKeys: !!checkKeys, serializeFunctions: !!serializeFunctions, ignoreUndefined: ignoreUndefined !== false };

  while (stack.length) {
    const frame = stack[stack.length - 1];
    const entry = nextEntry(frame, state.accessorPolicy);
    if (!entry) {
      ensure(state, 1);
      state.buffer[state.index++] = 0;
      const size = state.index - frame.start;
      state.budget.documentBytes(size, frame.start);
      NumberUtils.setInt32LE(state.buffer, frame.start, size);
      frame.pathSet.delete(frame.pathValue);
      stack.pop();
      frame.onClose?.(state.index);
      continue;
    }

    const { key, value, isArray } = entry;
    const pathName = valuePath(frame.path, key, isArray);
    state.budget.work(1, pathName);
    if (isArray) state.budget.arrayItem(pathName);
    else state.budget.key(pathName);
    if (!isArray) validateKey(key, options.checkKeys);
    writeValue(state, stack, frame, key, value, options, pathSet, pathName);
  }

  return { buffer: state.buffer, index: state.index };
}

function serializeInto(buffer, object, checkKeys, startingIndex, depth, serializeFunctions, ignoreUndefined, path, runtime) {
  return serializeDocument(
    buffer, object, checkKeys, startingIndex, depth,
    serializeFunctions, ignoreUndefined, path, runtime
  ).index;
}

module.exports = {
  serializeInto,
  serializeDocument,
};

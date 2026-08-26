const  { Binary }  = require('../binary');
const  { BSONError, BSONVersionError }  = require('../error');
const { BSONDepthError } = require('../enterprise/errors');
const  constants  = require('../constants');
const  { ByteUtils }  = require('../utils/byte-utils');
const  { isDate, isRegExp, isMap, isUint8Array }  = require('./utils');




function internalCalculateObjectSize(object, serializeFunctions, ignoreUndefined, runtime, depth = 0) {
  if (runtime?.maxDepth != null && depth > runtime.maxDepth) {
    throw new BSONDepthError(depth, runtime.maxDepth, { profile: runtime.profile || 'compat' });
  }
  // Start with 4 bytes for document size and 1 for terminating null.
  let totalLength = 4 + 1;

  if (Array.isArray(object)) {
    for (let i = 0; i < object.length; i++) {
      totalLength += calculateElement(i.toString(), object[i], serializeFunctions, true, ignoreUndefined, runtime, depth);
    }
  } else if (object instanceof Map || isMap(object)) {
    for (const [key, value] of object) {
      totalLength += calculateElement(key, value, serializeFunctions, false, ignoreUndefined, runtime, depth);
    }
  } else {
    if (typeof object?.toBSON === 'function') object = object.toBSON();
    for (const key of Object.keys(object)) {
      totalLength += calculateElement(key, object[key], serializeFunctions, false, ignoreUndefined, runtime, depth);
    }
  }

  return totalLength;
}

function calculateElement(name, value, serializeFunctions = false, isArray = false, ignoreUndefined = false, runtime, depth = 0) {
  // Use custom toBSON if available.
  if (typeof value?.toBSON === 'function') {
    value = value.toBSON();
  }

  switch (typeof value) {
    case 'string':
      // Type byte (1) + key + null terminator (1) + 4-byte length + string value + null terminator (1)
      return 1 + ByteUtils.utf8ByteLength(name) + 1 + 4 + ByteUtils.utf8ByteLength(value) + 1;
    case 'number':
      if (Math.floor(value) === value &&
          value >= constants.JS_INT_MIN &&
          value <= constants.JS_INT_MAX) {
        if (value >= constants.BSON_INT32_MIN && value <= constants.BSON_INT32_MAX) {
          // 32-bit integer: key length + 1 + 4 bytes + type byte
          return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) + (4 + 1);
        } else {
          return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) + (8 + 1);
        }
      } else {
        // 64-bit floating point number
        return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) + (8 + 1);
      }
    case 'undefined':
      if (isArray || !ignoreUndefined)
        return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) + 1;
      return 0;
    case 'boolean':
      return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) + (1 + 1);
    case 'object':
      if (value != null &&
          typeof value._bsontype === 'string' &&
          value[constants.BSON_VERSION_SYMBOL] !== constants.BSON_MAJOR_VERSION) {
        throw new BSONVersionError();
      } else if (value == null || value._bsontype === 'MinKey' || value._bsontype === 'MaxKey') {
        return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) + 1;
      } else if (value._bsontype === 'ObjectId') {
        return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) + (12 + 1);
      } else if (value instanceof Date || isDate(value)) {
        return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) + (8 + 1);
      } else if (
        value instanceof Uint8Array || isUint8Array(value)
      ) {
        return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) + (1 + 4 + 1) + value.byteLength;
      } else if (
        value._bsontype === 'Long' ||
        value._bsontype === 'Double' ||
        value._bsontype === 'Timestamp'
      ) {
        return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) + (8 + 1);
      } else if (value._bsontype === 'Int32') {
        return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) + (4 + 1);
      } else if (value._bsontype === 'Decimal128') {
        return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) + (16 + 1);
      } else if (value._bsontype === 'Code') {
        if (value.scope && typeof value.scope === 'object') {
          return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) +
                 1 + 4 + 4 + ByteUtils.utf8ByteLength(value.code.toString()) + 1 +
                 internalCalculateObjectSize(value.scope, serializeFunctions, ignoreUndefined, runtime, depth + 1);
        } else {
          return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) +
                 1 + 4 + ByteUtils.utf8ByteLength(value.code.toString()) + 1;
        }
      } else if (value._bsontype === 'Binary') {
        const binary = value;
        if (binary.sub_type === Binary.SUBTYPE_BYTE_ARRAY)
          return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) +
                 (binary.position + 1 + 4 + 1 + 4);
        else
          return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) +
                 (binary.position + 1 + 4 + 1);
      } else if (value._bsontype === 'BSONSymbol') {
        return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) +
               ByteUtils.utf8ByteLength(value.value) + 4 + 1 + 1;
      } else if (value._bsontype === 'DBRef') {
        const ordered_values = Object.assign({ $ref: value.collection, $id: value.oid }, value.fields);
        if (value.db != null) {
          ordered_values['$db'] = value.db;
        }
        return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) +
               1 + internalCalculateObjectSize(ordered_values, serializeFunctions, ignoreUndefined, runtime, depth + 1);
      } else if (value instanceof RegExp || isRegExp(value)) {
        return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) +
               1 + ByteUtils.utf8ByteLength(value.source) + 1 +
               (value.global ? 1 : 0) + (value.ignoreCase ? 1 : 0) + (value.multiline ? 1 : 0) + 1;
      } else if (value._bsontype === 'BSONRegExp') {
        return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) +
               1 + ByteUtils.utf8ByteLength(value.pattern) + 1 +
               ByteUtils.utf8ByteLength(value.options) + 1;
      } else {
        return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) +
               internalCalculateObjectSize(value, serializeFunctions, ignoreUndefined, runtime, depth + 1) + 1;
      }
    case 'function':
      if (serializeFunctions) {
        return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) +
               1 + 4 + ByteUtils.utf8ByteLength(value.toString()) + 1;
      }
      return 0;
    case 'bigint':
      return (name != null ? ByteUtils.utf8ByteLength(name) + 1 : 0) + (8 + 1);
    case 'symbol':
      return 0;
    default:
      throw new BSONError(`Unrecognized JS type: ${typeof value}`);
  }
}

module.exports = { internalCalculateObjectSize };

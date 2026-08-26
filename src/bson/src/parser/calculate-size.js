'use strict';

const { Binary } = require('../binary');
const { BSONError, BSONVersionError } = require('../error');
const constants = require('../constants');
const { ByteUtils } = require('../utils/byte-utils');
const { isDate, isMap, isRegExp, isUint8Array } = require('./utils');
const { BsonBudget } = require('../enterprise/security/BsonBudget');
const { readProperty } = require('../enterprise/security/AccessorPolicy');

function keyCost(name) {
  return 1 + ByteUtils.utf8ByteLength(name) + 1;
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

function callableToBSON(runtime, value, path) {
  if (!value) return null;
  const accessorPolicy = runtime.accessorPolicy || 'invoke';
  if (accessorPolicy === 'invoke') {
    const method = value.toBSON;
    return typeof method === 'function' ? method : null;
  }
  const descriptor = findPropertyDescriptor(value, 'toBSON');
  if (!descriptor) return null;
  if (!('value' in descriptor)) {
    if (accessorPolicy === 'skip') return null;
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

function applyToBSON(runtime, value, path, method = callableToBSON(runtime, value, path)) {
  if (typeof method !== 'function') return value;
  const policy = runtime.toBSONPolicy || 'invoke';
  if (policy === 'reject') throw new BSONError(`toBSON() is not permitted by the active BSON profile at ${path}`);
  if (policy === 'allowlist') {
    const allowed = runtime.toBSONAllowlist;
    const constructor = safeConstructor(value);
    const accepted = allowed instanceof Set
      ? (allowed.has(constructor) || allowed.has(constructor?.name))
      : Array.isArray(allowed)
        ? (allowed.includes(constructor) || allowed.includes(constructor?.name))
        : false;
    if (!accepted) throw new BSONError(`toBSON() constructor is not allowlisted at ${path}`);
  }
  return method.call(value);
}

function pathFor(parent, key, array) {
  if (!parent) return array ? `[${key}]` : String(key);
  return array ? `${parent}[${key}]` : `${parent}.${key}`;
}

function dbRefDocument(value) {
  let output = { $ref: value.collection || value.namespace, $id: value.oid };
  if (value.db != null) output.$db = value.db;
  return Object.assign(output, value.fields);
}

function frameFor(value, depth, path, onClose) {
  if (Array.isArray(value)) return { value, kind: 'array', cursor: 0, depth, path, onClose };
  if (value instanceof Map || isMap(value)) {
    return { value, kind: 'map', iterator: value.entries(), depth, path, onClose };
  }
  return { value, kind: 'object', keys: Object.keys(value), cursor: 0, depth, path, onClose };
}

function next(frame, accessorPolicy) {
  if (frame.kind === 'array') {
    if (frame.cursor >= frame.value.length) return null;
    const key = String(frame.cursor);
    return { key, value: frame.value[frame.cursor++], array: true };
  }
  if (frame.kind === 'map') {
    const item = frame.iterator.next();
    return item.done ? null : { key: item.value[0], value: item.value[1], array: false };
  }
  if (frame.cursor >= frame.keys.length) return null;
  const key = frame.keys[frame.cursor++];
  return {
    key,
    value: readProperty(frame.value, key, accessorPolicy, pathFor(frame.path, key, false)),
    array: false,
  };
}

function internalCalculateObjectSize(object, serializeFunctions = false, ignoreUndefined = true, runtime = {}) {
  const budget = runtime.budget || new BsonBudget(runtime.limits || {}, runtime.profile || 'compat');
  const accessorPolicy = runtime.accessorPolicy || 'invoke';
  let root = object;
  const rootToBSON = !Array.isArray(root) && !(root instanceof Map || isMap(root))
    ? callableToBSON(runtime, root, '$')
    : null;
  if (rootToBSON) root = applyToBSON(runtime, root, '$', rootToBSON);
  if (root == null || typeof root !== 'object') {
    throw new BSONError('calculateObjectSize requires an object, array, or Map');
  }

  let total = 5;
  const pathSet = new Set([root]);
  const stack = [frameFor(root, 0, '$')];

  while (stack.length) {
    const frame = stack[stack.length - 1];
    const entry = next(frame, accessorPolicy);
    if (!entry) {
      pathSet.delete(frame.value);
      stack.pop();
      frame.onClose?.();
      continue;
    }

    const { key, array } = entry;
    let value = entry.value;
    const currentPath = pathFor(frame.path, key, array);
    budget.work(1, currentPath);
    if (array) budget.arrayItem(currentPath); else budget.key(currentPath);
    const toBSON = callableToBSON(runtime, value, currentPath);
    if (toBSON) value = applyToBSON(runtime, value, currentPath, toBSON);

    const base = keyCost(key);
    const type = typeof value;
    if (value === undefined) {
      if (array || ignoreUndefined === false) total += base;
      continue;
    }
    if (value === null) { total += base; continue; }
    if (type === 'string') {
      const bytes = ByteUtils.utf8ByteLength(value);
      budget.stringBytes(bytes, currentPath);
      total += base + 4 + bytes + 1;
      continue;
    }
    if (type === 'number') {
      total += base + (!Object.is(value, -0) && Number.isSafeInteger(value) &&
        value >= constants.BSON_INT32_MIN && value <= constants.BSON_INT32_MAX ? 4 : 8);
      continue;
    }
    if (type === 'bigint') { total += base + 8; continue; }
    if (type === 'boolean') { total += base + 1; continue; }
    if (type === 'function') {
      if (serializeFunctions) {
        const bytes = ByteUtils.utf8ByteLength(value.toString());
        budget.stringBytes(bytes, currentPath);
        total += base + 4 + bytes + 1;
      }
      continue;
    }
    if (type === 'symbol') continue;

    if (type === 'object' && !value._bsontype) {
      if (value instanceof Date || isDate(value)) { total += base + 8; continue; }
      if (value instanceof Uint8Array || isUint8Array(value)) {
        budget.binaryBytes(value.length, currentPath);
        total += base + 4 + 1 + value.length;
        continue;
      }
      if (value instanceof RegExp || isRegExp(value)) {
        const bytes = ByteUtils.utf8ByteLength(value.source) +
          (value.global ? 1 : 0) + (value.ignoreCase ? 1 : 0) + (value.multiline ? 1 : 0);
        budget.stringBytes(bytes, currentPath);
        total += base + bytes + 2;
        continue;
      }
      if (pathSet.has(value)) throw new BSONError('Cannot convert circular structure to BSON');
      budget.depth(frame.depth + 1, currentPath);
      total += base + 5;
      pathSet.add(value);
      stack.push(frameFor(value, frame.depth + 1, currentPath));
      continue;
    }

    if (type !== 'object') throw new BSONError(`Unrecognized JS type: ${type}`);
    if (value[constants.BSON_VERSION_SYMBOL] !== constants.BSON_MAJOR_VERSION) throw new BSONVersionError();

    switch (value._bsontype) {
      case 'ObjectId': total += base + 12; break;
      case 'Long':
      case 'Timestamp':
      case 'Double': total += base + 8; break;
      case 'Int32': total += base + 4; break;
      case 'Decimal128': total += base + 16; break;
      case 'MinKey':
      case 'MaxKey': total += base; break;
      case 'Binary': {
        budget.binaryBytes(value.position, currentPath);
        total += base + 4 + 1 + value.position +
          (value.sub_type === Binary.SUBTYPE_BYTE_ARRAY ? 4 : 0);
        break;
      }
      case 'BSONSymbol': {
        const bytes = ByteUtils.utf8ByteLength(value.value);
        budget.stringBytes(bytes, currentPath);
        total += base + 4 + bytes + 1;
        break;
      }
      case 'BSONRegExp': {
        const bytes = ByteUtils.utf8ByteLength(value.pattern) + ByteUtils.utf8ByteLength(value.options);
        budget.stringBytes(bytes, currentPath);
        total += base + bytes + 2;
        break;
      }
      case 'Code': {
        const bytes = ByteUtils.utf8ByteLength(String(value.code));
        budget.stringBytes(bytes, currentPath);
        if (value.scope && typeof value.scope === 'object') {
          if (pathSet.has(value.scope)) throw new BSONError('Cannot convert circular structure to BSON');
          budget.depth(frame.depth + 1, `${currentPath}.$scope`);
          total += base + 4 + 4 + bytes + 1 + 5;
          pathSet.add(value.scope);
          stack.push(frameFor(value.scope, frame.depth + 1, `${currentPath}.$scope`));
        } else {
          total += base + 4 + bytes + 1;
        }
        break;
      }
      case 'DBRef': {
        const document = dbRefDocument(value);
        budget.depth(frame.depth + 1, currentPath);
        total += base + 5;
        pathSet.add(document);
        stack.push(frameFor(document, frame.depth + 1, currentPath));
        break;
      }
      default:
        throw new BSONError(`Unrecognized or invalid _bsontype: ${String(value._bsontype)}`);
    }
  }

  budget.documentBytes(total, 0);
  return total;
}

module.exports = { internalCalculateObjectSize };

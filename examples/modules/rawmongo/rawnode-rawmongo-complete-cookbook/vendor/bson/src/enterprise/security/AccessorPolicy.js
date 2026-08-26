'use strict';

const { BSONAccessorError } = require('../errors');

function ownDescriptor(object, key) {
  try { return Object.getOwnPropertyDescriptor(object, key); }
  catch { return null; }
}

function descriptorInChain(object, key) {
  let current = object;
  const seen = new Set();
  while (current && !seen.has(current)) {
    seen.add(current);
    const descriptor = ownDescriptor(current, key);
    if (descriptor) return descriptor;
    try { current = Object.getPrototypeOf(current); }
    catch { return null; }
  }
  return null;
}

function readProperty(object, key, policy = 'invoke', path = key) {
  if (policy === 'invoke') return object[key];
  const descriptor = ownDescriptor(object, key);
  if (!descriptor) return object[key];
  if (descriptor.get || descriptor.set) {
    if (policy === 'skip') return undefined;
    throw new BSONAccessorError(key, { path });
  }
  return descriptor.value;
}

/**
 * Resolve a method without accidentally executing an accessor. Prototype
 * methods are supported because most class-based toBSON implementations live
 * on the prototype rather than as own properties.
 */
function readMethod(object, key, policy = 'invoke', path = key) {
  if (!object) return null;
  if (policy === 'invoke') {
    const value = object[key];
    return typeof value === 'function' ? value : null;
  }
  const descriptor = descriptorInChain(object, key);
  if (!descriptor) return null;
  if (descriptor.get || descriptor.set) {
    if (policy === 'skip') return null;
    throw new BSONAccessorError(key, { path });
  }
  return typeof descriptor.value === 'function' ? descriptor.value : null;
}

module.exports = { readProperty, readMethod, descriptorInChain };

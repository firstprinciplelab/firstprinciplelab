'use strict';

let tokenCounter = 0;

export class InjectionToken {
  constructor(description, options = {}) {
    const name = String(description || `token-${++tokenCounter}`);
    this.description = name;
    this.id = options.id || Symbol(name);
    this.namespace = options.namespace || null;
    Object.freeze(this);
  }

  toString() {
    return this.namespace ? `Token(${this.namespace}:${this.description})` : `Token(${this.description})`;
  }

  [Symbol.toPrimitive]() {
    return this.toString();
  }
}

export function createToken(description, options = {}) {
  return new InjectionToken(description, options);
}

export function isInjectionToken(value) {
  return value instanceof InjectionToken;
}

export function describeServiceKey(key) {
  if (key instanceof InjectionToken) return key.toString();
  if (typeof key === 'function') return key.name || '[anonymous class/function]';
  if (typeof key === 'symbol') return key.description ? `Symbol(${key.description})` : String(key);
  return String(key);
}

export default createToken;

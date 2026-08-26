'use strict';

const DESCRIPTOR = Symbol.for('rawnode.container.dependency-descriptor');

function descriptor(kind, payload = {}) {
  return Object.freeze({ [DESCRIPTOR]: true, kind, ...payload });
}

export function optional(key, fallback = undefined) {
  return descriptor('optional', { key, fallback });
}

export function lazy(key) {
  return descriptor('lazy', { key });
}

export function tagged(tag) {
  return descriptor('tagged', { tag });
}

export function all(tag) {
  return tagged(tag);
}

export function factory(key) {
  return descriptor('factory', { key });
}

export function config(path, fallback = undefined) {
  return descriptor('config', { path, fallback });
}

export function scopeValue(key, fallback = undefined, scope = null) {
  return descriptor('scope-value', { key, fallback, scope });
}

export function forwardRef(resolver) {
  if (typeof resolver !== 'function') throw new TypeError('forwardRef() requires a function.');
  return descriptor('forward-ref', { resolver });
}

export function literal(value) {
  return descriptor('literal', { value });
}

export function isDependencyDescriptor(value) {
  return !!(value && typeof value === 'object' && value[DESCRIPTOR] === true);
}

export function unwrapForwardRef(value) {
  return isDependencyDescriptor(value) && value.kind === 'forward-ref' ? value.resolver() : value;
}

export { DESCRIPTOR as DEPENDENCY_DESCRIPTOR };

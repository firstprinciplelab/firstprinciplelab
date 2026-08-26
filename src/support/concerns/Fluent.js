'use strict';

import { deepFreeze, redact } from '../safe.js';

export class Fluent {
  constructor(attributes = {}) { this.attributes = Object.assign(Object.create(null), attributes || {}); }
  get(key, fallback = undefined) { const value = dataGet(this.attributes, key, MISSING); return value === MISSING ? fallback : value; }
  set(key, value) { dataSet(this.attributes, key, value); return this; }
  has(key) { return dataGet(this.attributes, key, MISSING) !== MISSING; }
  delete(key) { return dataDelete(this.attributes, key); }
  merge(values = {}) { for (const [key, value] of Object.entries(values)) this.set(key, value); return this; }
  only(keys = []) { return new Fluent(Object.fromEntries(keys.filter((key) => this.has(key)).map((key) => [key, this.get(key)]))); }
  except(keys = []) { const denied = new Set(keys); return new Fluent(Object.fromEntries(Object.entries(this.attributes).filter(([key]) => !denied.has(key)))); }
  snapshot(options = {}) { return deepFreeze(options.redact === false ? structuredClone(this.attributes) : redact(this.attributes, options)); }
  toJSON() { return structuredClone(this.attributes); }
  [Symbol.iterator]() { return Object.entries(this.attributes)[Symbol.iterator](); }
}
const MISSING = Symbol('missing');
function dataGet(target, path, fallback) { let current = target; for (const segment of pathSegments(path, false)) { if (current == null || !Object.prototype.hasOwnProperty.call(current, segment)) return fallback; current = current[segment]; } return current; }
function dataSet(target, path, value) { const parts = pathSegments(path, true); let current = target; for (let index = 0; index < parts.length - 1; index++) { const key = parts[index]; if (!Object.prototype.hasOwnProperty.call(current, key) || !current[key] || typeof current[key] !== 'object') current[key] = Object.create(null); current = current[key]; } current[parts.at(-1)] = value; }
function dataDelete(target, path) { const parts = pathSegments(path, true); let current = target; for (let index = 0; index < parts.length - 1; index++) { current = current?.[parts[index]]; if (!current) return false; } return delete current[parts.at(-1)]; }
const BLOCKED_PATH_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor']);
function pathSegments(path, forMutation) {
  const parts = String(path ?? '').split('.').filter((segment) => segment.length > 0);
  if (!parts.length) throw new TypeError('Fluent path must not be empty.');
  if (forMutation) {
    const blocked = parts.find((segment) => BLOCKED_PATH_SEGMENTS.has(segment));
    if (blocked) throw new TypeError(`Unsafe Fluent path segment '${blocked}'.`);
  }
  return parts;
}
export default Fluent;

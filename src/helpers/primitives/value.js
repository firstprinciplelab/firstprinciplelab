'use strict';
export function value(input, ...args) { return typeof input === 'function' ? input(...args) : input; }
export function tap(input, callback) { callback?.(input); return input; }
export async function tapAsync(input, callback) { await callback?.(input); return input; }
export function pipe(input, ...callbacks) { return callbacks.flat().reduce((current, callback) => callback(current), input); }
export async function pipeAsync(input, ...callbacks) { let current = input; for (const callback of callbacks.flat()) current = await callback(current); return current; }
export function blank(input) {
  if (input == null) return true;
  if (typeof input === 'string') return input.trim().length === 0;
  if (Array.isArray(input) || ArrayBuffer.isView(input)) return input.length === 0;
  if (input instanceof Map || input instanceof Set) return input.size === 0;
  if (typeof input === 'object') return Object.keys(input).length === 0;
  return false;
}
export function filled(input) { return !blank(input); }
export function when(condition, truthy, falsy = undefined) { return value(condition) ? value(truthy) : value(falsy); }
export async function whenAsync(condition, truthy, falsy = undefined) { return await value(condition) ? await value(truthy) : await value(falsy); }
export function unless(condition, callback, fallback = undefined) { return when(!value(condition), callback, fallback); }
export function rescue(callback, fallback = null, report = null) { try { return callback(); } catch (error) { report?.(error); return value(fallback, error); } }
export async function rescueAsync(callback, fallback = null, report = null) { try { return await callback(); } catch (error) { await report?.(error); return await value(fallback, error); } }
export class OptionalValue {
  constructor(input) { this.value = input; Object.freeze(this); }
  get(path = null, fallback = null) { if (this.value == null) return value(fallback); if (path == null) return this.value; let current = this.value; for (const part of String(path).split('.')) { if (current == null) return value(fallback); current = current[part]; } return current === undefined ? value(fallback) : current; }
  map(callback) { return new OptionalValue(this.value == null ? null : callback(this.value)); }
  call(method, ...args) { if (this.value == null) return null; const fn = this.value?.[method]; return typeof fn === 'function' ? fn.apply(this.value, args) : null; }
  orElse(fallback) { return this.value == null ? value(fallback) : this.value; }
  present(callback) { if (this.value != null) callback(this.value); return this; }
  isPresent() { return this.value != null; }
  unwrap() { return this.value; }
}
export function optional(input, callback = undefined) { if (callback !== undefined) return input == null ? null : callback(input); return new OptionalValue(input); }
export function throwIf(condition, error = new Error('Condition failed.')) { if (value(condition)) throw typeof error === 'function' ? error() : error; }
export function throwUnless(condition, error = new Error('Condition failed.')) { if (!value(condition)) throw typeof error === 'function' ? error() : error; }

'use strict';

import { setTimeout as sleepTimer } from 'node:timers/promises';

export function value(input, ...args) { return typeof input === 'function' ? input(...args) : input; }
export function tap(input, callback = null) { if (typeof callback === 'function') callback(input); return input; }
export function pipe(input, ...callbacks) { return callbacks.flat().reduce((current, callback) => callback(current), input); }
export function optional(input, callback = null, fallback = null) { if (input == null) return fallback; return typeof callback === 'function' ? callback(input) : new OptionalValue(input); }
export function throwIf(condition, error, ...args) { if (value(condition)) throw normalizeError(error, args); return condition; }
export function throwUnless(condition, error, ...args) { if (!value(condition)) throw normalizeError(error, args); return condition; }
export async function rescue(callback, fallback = null, options = {}) { try { return await callback(); } catch (error) { if (typeof options.report === 'function') await options.report(error); if (options.throw === true) throw error; return value(fallback, error); } }

export async function retry(attempts, callback, options = {}) {
  const maximum = Math.max(1, Number(attempts) || 1);
  let lastError = null;
  for (let attempt = 1; attempt <= maximum; attempt++) {
    if (options.signal?.aborted) throw options.signal.reason instanceof Error ? options.signal.reason : Object.assign(new Error('Retry operation aborted.'), { code: 'SUPPORT_RETRY_ABORTED' });
    try { return await callback(attempt); }
    catch (error) {
      lastError = error;
      if (attempt >= maximum || (typeof options.when === 'function' && !await options.when(error, attempt))) throw error;
      const base = typeof options.delay === 'function' ? Number(await options.delay(attempt, error)) : Number(options.delay ?? 0);
      const exponential = options.exponential === true ? base * 2 ** (attempt - 1) : base;
      const jitter = options.jitter ? Math.random() * Math.max(1, Number(options.jitter === true ? exponential * 0.2 : options.jitter)) : 0;
      const delay = Math.max(0, exponential + jitter);
      if (delay > 0) await sleepTimer(delay, undefined, { signal: options.signal, ref: options.ref === true });
    }
  }
  throw lastError;
}

export async function withTimeout(work, timeoutMs, options = {}) {
  const timeout = Math.max(0, Number(timeoutMs) || 0);
  const controller = options.controller || new AbortController();
  const signal = options.signal || null;
  const abortError = (reason = signal?.reason) => reason instanceof Error
    ? reason
    : Object.assign(new Error(options.abortMessage || 'Operation was aborted.'), {
        code: options.abortCode || 'SUPPORT_ABORTED',
        reason: reason ?? null,
      });
  if (signal?.aborted) {
    const error = abortError();
    controller.abort(error);
    throw error;
  }

  let timer = null;
  let upstream = null;
  let rejectAbort = null;
  const operation = Promise.resolve().then(() => typeof work === 'function' ? work(controller.signal) : work);
  const racers = [operation];

  if (timeout > 0) {
    racers.push(new Promise((_, reject) => {
      timer = setTimeout(() => {
        const error = Object.assign(new Error(options.message || `Operation exceeded ${timeout}ms.`), { code: options.code || 'SUPPORT_TIMEOUT', timeoutMs: timeout });
        controller.abort(error);
        reject(error);
      }, timeout);
      if (options.unref !== false) timer.unref?.();
    }));
  }

  if (signal) {
    racers.push(new Promise((_, reject) => { rejectAbort = reject; }));
    upstream = () => {
      const error = abortError(signal.reason);
      controller.abort(error);
      rejectAbort?.(error);
    };
    signal.addEventListener('abort', upstream, { once: true });
  }

  try { return await Promise.race(racers); }
  finally {
    if (timer) clearTimeout(timer);
    if (signal && upstream) signal.removeEventListener('abort', upstream);
  }
}


export function once(callback) {
  if (typeof callback !== 'function') throw new TypeError('once(callback) requires a function.');
  let called = false; let output;
  return function onceWrapper(...args) { if (!called) { called = true; output = callback.apply(this, args); } return output; };
}

export function memoize(callback, options = {}) {
  if (typeof callback !== 'function') throw new TypeError('memoize(callback) requires a function.');
  const primitive = new Map();
  const objects = new WeakMap();
  const keyOf = options.key || ((...args) => args.length === 1 ? args[0] : JSON.stringify(args));
  return function memoized(...args) {
    const key = keyOf(...args);
    const map = key && (typeof key === 'object' || typeof key === 'function') ? objects : primitive;
    if (map.has(key)) return map.get(key);
    const output = callback.apply(this, args);
    map.set(key, output);
    if (output && typeof output.then === 'function' && options.cacheRejected !== true) output.catch(() => map.delete(key));
    if (primitive.size > (options.maxEntries || 10_000)) primitive.delete(primitive.keys().next().value);
    return output;
  };
}

export function dataGet(target, path, fallback = undefined) { let current = target; for (const segment of pathSegments(path, false)) { if (current == null || !Object.prototype.hasOwnProperty.call(current, segment)) return value(fallback); current = current[segment]; } return current; }
export function dataHas(target, path) { return dataGet(target, path, MISSING) !== MISSING; }
export function dataSet(target, path, entry) { const parts = pathSegments(path, true); let current = target; if (!current || (typeof current !== 'object' && typeof current !== 'function')) throw new TypeError('dataSet() target must be an object.'); for (let index = 0; index < parts.length - 1; index++) { const key = parts[index]; if (!Object.prototype.hasOwnProperty.call(current, key) || !current[key] || typeof current[key] !== 'object') current[key] = Object.create(null); current = current[key]; } current[parts.at(-1)] = entry; return target; }
export function blank(input) { if (input == null) return true; if (typeof input === 'string') return input.trim().length === 0; if (Array.isArray(input)) return input.length === 0; if (input instanceof Map || input instanceof Set) return input.size === 0; if (typeof input === 'object') return Object.keys(input).length === 0; return false; }
export function filled(input) { return !blank(input); }
export function defer(callback) { return queueMicrotask(callback); }
export async function safeCall(callback, fallback = undefined, ...args) { try { return await callback(...args); } catch { return value(fallback); } }

class OptionalValue {
  constructor(value) { this.value = value; }
  get(path, fallback = null) { return dataGet(this.value, path, fallback); }
  call(method, ...args) { return typeof this.value?.[method] === 'function' ? this.value[method](...args) : null; }
  map(callback) { return optional(callback(this.value)); }
  or(fallback) { return this.value ?? value(fallback); }
}
function normalizeError(error, args) { if (error instanceof Error) return error; if (typeof error === 'function') return new error(...args); return new Error(String(error || 'Condition failed.')); }
const BLOCKED_PATH_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor']);
function pathSegments(path, forMutation = false) {
  const parts = String(path ?? '').split('.').filter((segment) => segment.length > 0);
  if (!parts.length) throw new TypeError('Data path must not be empty.');
  if (forMutation) {
    const blocked = parts.find((segment) => BLOCKED_PATH_SEGMENTS.has(segment));
    if (blocked) throw new TypeError(`Unsafe data path segment '${blocked}'.`);
  }
  return parts;
}
const MISSING = Symbol('missing');

'use strict';

export function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function clone(value, seen = new WeakMap()) {
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  if (Array.isArray(value)) {
    const output = [];
    seen.set(value, output);
    for (const item of value) output.push(clone(item, seen));
    return output;
  }
  if (value instanceof Date) return new Date(value.getTime());
  if (value instanceof Map) return new Map(Array.from(value, ([key, item]) => [clone(key, seen), clone(item, seen)]));
  if (value instanceof Set) return new Set(Array.from(value, (item) => clone(item, seen)));
  if (!isPlainObject(value)) return value;
  const output = Object.create(Object.getPrototypeOf(value));
  seen.set(value, output);
  for (const [key, item] of Object.entries(value)) output[key] = clone(item, seen);
  return output;
}

export function deepMerge(base, ...sources) {
  const output = clone(isPlainObject(base) ? base : {});
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (value === undefined) continue;
      if (isPlainObject(value) && isPlainObject(output[key])) output[key] = deepMerge(output[key], value);
      else output[key] = clone(value);
    }
  }
  return output;
}

export function deepGet(value, key, fallback = undefined) {
  if (!key) return value === undefined ? fallback : value;
  let current = value;
  for (const part of String(key).split('.').filter(Boolean)) {
    if (current == null) return fallback;
    current = current[part];
  }
  return current === undefined ? fallback : current;
}

export function asArray(value) {
  if (value == null || value === false) return [];
  if (Array.isArray(value)) return value;
  if (value instanceof Set) return Array.from(value);
  return [value];
}

export function uniqueStrings(value, options = {}) {
  const separator = options.separator || ',';
  const list = Array.isArray(value)
    ? value
    : value instanceof Set
      ? Array.from(value)
      : value == null || value === false
        ? []
        : String(value).split(separator);
  const output = [];
  const seen = new Set();
  for (const item of list) {
    const normalized = String(item ?? '').trim();
    const key = options.caseSensitive === true ? normalized : normalized.toLowerCase();
    if (!normalized || seen.has(key)) continue;
    seen.add(key);
    output.push(normalized);
  }
  return output;
}

export function normalizeBoolean(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'n', 'off', 'disable', 'disabled'].includes(normalized)) return false;
  return fallback;
}

export function normalizeInteger(value, fallback, options = {}) {
  const number = Number(value);
  const minimum = options.minimum ?? Number.MIN_SAFE_INTEGER;
  const maximum = options.maximum ?? Number.MAX_SAFE_INTEGER;
  return Number.isSafeInteger(number) && number >= minimum && number <= maximum ? number : fallback;
}

export function normalizeName(value) {
  return String(value || '').trim().toLowerCase();
}

export function firstToken(signature) {
  return String(signature || '').trim().split(/\s+/)[0] || '';
}

export function commandNamespace(name) {
  const value = normalizeName(firstToken(name));
  return value.includes(':') ? value.split(':')[0] : 'general';
}

export function commandBindingKey(signature, fallback = 'custom') {
  const token = firstToken(signature) || fallback;
  const safe = token
    .replace(/:/g, '.')
    .replace(/[^a-zA-Z0-9_.-]+/g, '.')
    .replace(/\.+/g, '.')
    .replace(/^\.|\.$/g, '')
    .toLowerCase();
  return `command.${safe || fallback}`;
}

export function bindingToCommandName(binding) {
  return normalizeName(String(binding || '').replace(/^command\./, '').replace(/\./g, ':'));
}

export function safeResolve(app, key, fallback = null) {
  try {
    if (typeof app?.resolve === 'function') {
      const value = app.resolve(key);
      return value == null ? fallback : value;
    }
    if (typeof app?.container?.resolve === 'function') {
      const value = app.container.resolve(key);
      return value == null ? fallback : value;
    }
  } catch {}
  return fallback;
}

export async function safeResolveAsync(app, key, fallback = null, options = {}) {
  try {
    if (typeof app?.resolveAsync === 'function') {
      const value = await app.resolveAsync(key, options);
      return value == null ? fallback : value;
    }
    if (typeof app?.container?.resolveAsync === 'function') {
      const value = await app.container.resolveAsync(key, options);
      return value == null ? fallback : value;
    }
    return safeResolve(app, key, fallback);
  } catch {
    return fallback;
  }
}

export function hasBinding(app, key) {
  try { if (typeof app?.has === 'function' && app.has(key)) return true; } catch {}
  try { if (typeof app?.container?.has === 'function' && app.container.has(key)) return true; } catch {}
  return false;
}

export function bindSingleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  if (typeof app?.container?.singleton === 'function') return app.container.singleton(key, factory);
  if (typeof app?.bind === 'function') return app.bind(key, factory, { singleton: true });
  throw new TypeError(`Application container cannot bind singleton [${String(key)}].`);
}

export function bindInstance(app, key, value) {
  if (typeof app?.instance === 'function') return app.instance(key, value);
  if (typeof app?.container?.instance === 'function') return app.container.instance(key, value);
  return bindSingleton(app, key, () => value);
}

export function aliasBinding(app, alias, target) {
  try { if (typeof app?.alias === 'function') return app.alias(alias, target); } catch {}
  try { if (typeof app?.container?.alias === 'function') return app.container.alias(alias, target); } catch {}
  return undefined;
}

export function tagBinding(app, key, ...tags) {
  try { if (typeof app?.tag === 'function') return app.tag(key, ...tags); } catch {}
  try { if (typeof app?.container?.tag === 'function') return app.container.tag(key, ...tags); } catch {}
  return undefined;
}

export function resolveRoot(app) {
  if (typeof app?.rootPath === 'string' && app.rootPath) return app.rootPath;
  if (typeof app?.basePath === 'function') {
    try { const value = app.basePath(); if (value) return String(value); } catch {}
  }
  if (typeof app?.basePath === 'string' && app.basePath) return app.basePath;
  return process.cwd();
}

export function safeDispatch(app, event, payload = {}) {
  const events = safeResolve(app, 'events', null);
  try {
    if (typeof events?.dispatch === 'function') return events.dispatch(event, payload);
    if (typeof events?.emit === 'function') return events.emit(event, payload);
  } catch {}
  return undefined;
}


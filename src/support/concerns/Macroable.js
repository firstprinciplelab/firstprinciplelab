'use strict';

const REGISTRIES = new WeakMap();
function registry(target) { let map = REGISTRIES.get(target); if (!map) { map = new Map(); REGISTRIES.set(target, map); } return map; }

export function macro(target, name, callback, options = {}) {
  if (!target || (typeof target !== 'function' && typeof target !== 'object')) throw new TypeError('macro(target, name, callback) requires a target.');
  if (typeof callback !== 'function') throw new TypeError('Macro callback must be a function.');
  const key = String(name || '').trim();
  if (!key) throw new TypeError('Macro name is required.');
  const map = registry(target);
  if (map.has(key) && options.replace !== true) throw new Error(`Macro '${key}' is already registered.`);
  map.set(key, { callback, owner: options.owner || null, static: options.static === true, registeredAt: Date.now() });
  return target;
}
export function hasMacro(target, name) { return registry(target).has(String(name)); }
export function flushMacros(target, owner = null) {
  const map = registry(target);
  if (owner == null) { const count = map.size; map.clear(); return count; }
  let count = 0;
  for (const [key, entry] of map) if (entry.owner === owner) { map.delete(key); count++; }
  return count;
}
export function callMacro(target, receiver, name, args = []) {
  const entry = registry(target).get(String(name));
  if (!entry) throw new TypeError(`Macro '${String(name)}' is not registered.`);
  return entry.callback.apply(entry.static ? target : receiver, args);
}
export function mixin(target, source, options = {}) {
  const descriptors = typeof source === 'function' ? Object.getOwnPropertyDescriptors(source.prototype) : Object.getOwnPropertyDescriptors(source || {});
  for (const [name, descriptor] of Object.entries(descriptors)) {
    if (name === 'constructor' || typeof descriptor.value !== 'function') continue;
    macro(target, name, descriptor.value, options);
  }
  return target;
}
export function applyMacroable(Target, options = {}) {
  if (typeof Target !== 'function') throw new TypeError('applyMacroable(Target) requires a constructor.');
  const maxMacros = Math.max(1, Number(options.maxMacros) || 10_000);
  Object.defineProperties(Target, {
    macro: { value(name, callback, opts = {}) { if (registry(Target).size >= maxMacros && !hasMacro(Target, name)) throw new RangeError(`Macro registry exceeds ${maxMacros} entries.`); macro(Target, name, callback, { ...options, ...opts, static: true }); return this; } },
    mixin: { value(source, opts = {}) { mixin(Target, source, { ...options, ...opts, static: true }); return this; } },
    hasMacro: { value(name) { return hasMacro(Target, name); } },
    flushMacros: { value(owner = null) { return flushMacros(Target, owner); } },
  });
  return new Proxy(Target, {
    get(target, property, receiver) {
      if (Reflect.has(target, property)) return Reflect.get(target, property, receiver);
      if (hasMacro(target, property)) return (...args) => callMacro(target, target, property, args);
      return undefined;
    },
    construct(target, args, newTarget) {
      const instance = Reflect.construct(target, args, newTarget);
      return new Proxy(instance, {
        get(object, property, receiver) {
          if (Reflect.has(object, property)) return Reflect.get(object, property, receiver);
          if (hasMacro(target, property)) return (...values) => callMacro(target, object, property, values);
          return undefined;
        },
      });
    },
  });
}

export class Macroable {
  static macro(name, callback, options = {}) { macro(this, name, callback, { ...options, static: true }); return this; }
  static mixin(source, options = {}) { mixin(this, source, { ...options, static: true }); return this; }
  static hasMacro(name) { return hasMacro(this, name); }
  static flushMacros(owner = null) { return flushMacros(this, owner); }
  macroCall(name, ...args) { return callMacro(this.constructor, this, name, args); }
}

export default Macroable;

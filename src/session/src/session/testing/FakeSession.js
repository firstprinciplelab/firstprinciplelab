'use strict';

/** Lightweight fluent fake for controller/unit tests that do not need cookies. */
export class FakeSession {
  constructor(data = {}) { this.data = Object.assign(Object.create(null), data); this.flashes = Object.create(null); this.destroyed = false; }
  get(path, fallback = null) { const value = get(this.data, path); return value === undefined ? fallback : value; }
  set(path, value) { set(this.data, path, value); return this; }
  put(path, value) { return this.set(path, value); }
  has(path) { return get(this.data, path) !== undefined; }
  missing(path) { return !this.has(path); }
  forget(path) { remove(this.data, path); return this; }
  pull(path, fallback = null) { const value = this.get(path, fallback); this.forget(path); return value; }
  all() { return structuredCloneSafe(this.data); }
  snapshot() { return this.all(); }
  clear() { for (const key of Object.keys(this.data)) delete this.data[key]; return this; }
  flash(key, value) { if (arguments.length === 1) return this.flashes[key]; this.flashes[key] = value; return this; }
  old(path = null, fallback = null) { const input = this.flashes._old_input || {}; return path == null ? structuredCloneSafe(input) : (get(input, path) ?? fallback); }
  withInput(input) { return this.flash('_old_input', input); }
  destroy() { this.destroyed = true; return this.clear(); }
}
function parts(path) { return Array.isArray(path) ? path.map(String) : String(path || '').split('.').filter(Boolean); }
function get(object, path) { let cursor = object; for (const key of parts(path)) cursor = cursor == null ? undefined : cursor[key]; return cursor; }
function set(object, path, value) { const keys = parts(path); let cursor = object; for (let index = 0; index < keys.length - 1; index++) cursor = cursor[keys[index]] ||= Object.create(null); if (keys.length) cursor[keys.at(-1)] = value; }
function remove(object, path) { const keys = parts(path); let cursor = object; for (let index = 0; index < keys.length - 1; index++) cursor = cursor?.[keys[index]]; if (cursor) delete cursor[keys.at(-1)]; }
function structuredCloneSafe(value) { try { return structuredClone(value); } catch { return JSON.parse(JSON.stringify(value)); } }
export default FakeSession;

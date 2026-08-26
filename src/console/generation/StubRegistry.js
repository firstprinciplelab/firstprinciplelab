'use strict';

export class StubRegistry {
  constructor(options = {}) {
    this.duplicate = options.duplicate || 'error';
    this.stubs = new Map(Object.entries(options.stubs || {}));
  }
  register(name, renderer, options = {}) {
    const key = String(name || '').trim();
    if (!key || (typeof renderer !== 'function' && typeof renderer !== 'string')) throw new TypeError('Stub requires a name and renderer/string.');
    if (this.stubs.has(key) && (options.replace !== true && this.duplicate === 'error')) throw new Error(`Stub already registered: ${key}`);
    this.stubs.set(key, renderer);
    return this;
  }
  has(name) { return this.stubs.has(String(name)); }
  render(name, data = {}) {
    const renderer = this.stubs.get(String(name));
    if (renderer == null) throw new Error(`Stub not found: ${name}`);
    if (typeof renderer === 'function') return String(renderer(data));
    return String(renderer).replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_match, key) => deepGet(data, key, ''));
  }
  names() { return [...this.stubs.keys()].sort(); }
}
function deepGet(value, key, fallback) {
  let cursor = value;
  for (const part of String(key).split('.')) {
    if (cursor == null || typeof cursor !== 'object' || !(part in cursor)) return fallback;
    cursor = cursor[part];
  }
  return cursor ?? fallback;
}
export default StubRegistry;

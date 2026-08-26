'use strict';

const INVALID_NAME = /[^!#$%&'*+.^_`|~0-9A-Za-z-]/;
const INVALID_VALUE = /[\r\n\0]/;

export class HeaderBag {
  constructor(input = undefined) {
    this.map = new Map();
    if (input) this.merge(input);
  }

  set(name, value) {
    const normalized = normalizeHeaderName(name);
    if (value == null) { this.map.delete(normalized); return this; }
    const values = Array.isArray(value) ? value.map(normalizeHeaderValue) : [normalizeHeaderValue(value)];
    this.map.set(normalized, { name: canonicalHeaderName(name), values });
    return this;
  }

  append(name, value) {
    const normalized = normalizeHeaderName(name);
    const entry = this.map.get(normalized);
    if (!entry) return this.set(name, value);
    const values = Array.isArray(value) ? value : [value];
    entry.values.push(...values.map(normalizeHeaderValue));
    return this;
  }

  get(name, fallback = undefined) {
    const entry = this.map.get(String(name).toLowerCase());
    if (!entry) return fallback;
    return entry.values.length === 1 ? entry.values[0] : entry.values.join(', ');
  }

  getAll(name) { return this.map.get(String(name).toLowerCase())?.values.slice() || []; }
  has(name) { return this.map.has(String(name).toLowerCase()); }
  delete(name) { return this.map.delete(String(name).toLowerCase()); }
  clear() { this.map.clear(); return this; }

  merge(input, { replace = true } = {}) {
    if (input instanceof HeaderBag) {
      for (const [key, entry] of input.map) {
        if (replace || !this.map.has(key)) this.map.set(key, { name: entry.name, values: entry.values.slice() });
      }
      return this;
    }
    if (typeof input?.forEach === 'function' && input.constructor?.name === 'Headers') {
      input.forEach((value, name) => { if (replace || !this.has(name)) this.set(name, value); });
      return this;
    }
    for (const [name, value] of Object.entries(input || {})) {
      if (replace || !this.has(name)) this.set(name, value);
    }
    return this;
  }

  clone() { return new HeaderBag(this); }
  entries() { return Array.from(this.map.values(), ({ name, values }) => [name, values.length === 1 ? values[0] : values.slice()]); }
  keys() { return Array.from(this.map.values(), ({ name }) => name); }
  values() { return Array.from(this.map.values(), ({ values }) => values.length === 1 ? values[0] : values.slice()); }
  [Symbol.iterator]() { return this.entries()[Symbol.iterator](); }

  toObject({ preserveArrays = false, lowercase = false } = {}) {
    const output = Object.create(null);
    for (const [key, entry] of this.map) {
      const name = lowercase ? key : entry.name;
      output[name] = preserveArrays && entry.values.length > 1 ? entry.values.slice() : entry.values.join(', ');
    }
    return output;
  }

  byteLength() {
    let bytes = 0;
    for (const entry of this.map.values()) {
      for (const value of entry.values) bytes += Buffer.byteLength(entry.name) + Buffer.byteLength(value) + 4;
    }
    return bytes;
  }
}

export function normalizeHeaderName(name) {
  const value = String(name || '').trim();
  if (!value || INVALID_NAME.test(value)) throw Object.assign(new TypeError(`Invalid HTTP header name: ${value || '(empty)'}`), { code: 'HTTP_HEADER_NAME_INVALID' });
  return value.toLowerCase();
}

export function normalizeHeaderValue(value) {
  const output = String(value);
  if (INVALID_VALUE.test(output)) throw Object.assign(new TypeError('HTTP header values cannot contain CR, LF, or NUL characters.'), { code: 'HTTP_HEADER_VALUE_INVALID' });
  return output;
}

function canonicalHeaderName(name) {
  return String(name).toLowerCase().split('-').map((part) => part ? part[0].toUpperCase() + part.slice(1) : part).join('-');
}

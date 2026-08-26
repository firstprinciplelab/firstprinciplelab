'use strict';
export function arrayWrap(value) { return value == null ? [] : Array.isArray(value) ? value : [value]; }
export function arrayFirst(values, callback = null, fallback = null) { for (const value of values || []) if (!callback || callback(value)) return value; return typeof fallback === 'function' ? fallback() : fallback; }
export function arrayLast(values, callback = null, fallback = null) { const list = Array.isArray(values) ? values : [...(values || [])]; for (let index = list.length - 1; index >= 0; index--) if (!callback || callback(list[index])) return list[index]; return typeof fallback === 'function' ? fallback() : fallback; }
export function unique(values, selector = (value) => value) { const seen = new Set(); const output = []; for (const value of values || []) { const key = selector(value); if (seen.has(key)) continue; seen.add(key); output.push(value); } return output; }
export function groupBy(values, selector) { const output = new Map(); for (const value of values || []) { const key = selector(value); const list = output.get(key) || []; list.push(value); output.set(key, list); } return output; }
export function keyBy(values, selector) { const output = new Map(); for (const value of values || []) output.set(selector(value), value); return output; }
export function chunk(values, size) { const length = Math.max(1, Math.trunc(Number(size) || 1)); const list = Array.isArray(values) ? values : [...(values || [])]; const output = []; for (let index = 0; index < list.length; index += length) output.push(list.slice(index, index + length)); return output; }
export function flatten(values, depth = Infinity) { return arrayWrap(values).flat(depth); }

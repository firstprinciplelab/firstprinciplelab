'use strict';
import { randomBytes } from 'node:crypto';
import { Stringable, str } from '../fluent/Stringable.js';
export { Stringable, str };
export function slug(value, separator = '-') { return str(value).slug(separator).toString(); }
export function camel(value) { return str(value).camel().toString(); }
export function pascal(value) { return str(value).pascal().toString(); }
export function snake(value, delimiter = '_') { return str(value).snake(delimiter).toString(); }
export function kebab(value) { return str(value).kebab().toString(); }
export function headline(value) { return str(value).headline().toString(); }
export function title(value) { return str(value).title().toString(); }
export function limit(value, length = 100, ending = '…') { return str(value).limit(length, ending).toString(); }
export function mask(value, character = '*', start = 0, length = null) { const points = [...String(value ?? '')]; const from = start < 0 ? Math.max(0, points.length + start) : Math.min(points.length, start); const count = length == null ? points.length - from : Math.max(0, Math.min(points.length - from, Math.trunc(Number(length) || 0))); points.splice(from, count, ...Array(count).fill(String(character || '*').at(0))); return points.join(''); }
export function randomString(length = 32, alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789') {
  const size = Math.max(0, Math.min(1_000_000, Math.trunc(Number(length) || 0)));
  const symbols = [...String(alphabet || '')];
  if (!symbols.length) throw new TypeError('randomString alphabet cannot be empty.');
  if (symbols.length > 0x1_0000_0000) throw new RangeError('randomString alphabet exceeds the supported size.');
  const output = [];
  const domain = 0x1_0000_0000;
  const limit = domain - (domain % symbols.length);
  while (output.length < size) {
    const remaining = size - output.length;
    const buffer = randomBytes(Math.max(64, Math.min(4096, remaining * 2)) * 4);
    for (let offset = 0; offset + 4 <= buffer.length; offset += 4) {
      const sample = buffer.readUInt32LE(offset);
      if (sample >= limit) continue;
      output.push(symbols[sample % symbols.length]);
      if (output.length >= size) break;
    }
  }
  return output.join('');
}
export const studly = pascal;

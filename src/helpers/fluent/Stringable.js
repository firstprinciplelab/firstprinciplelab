'use strict';
export class Stringable {
  constructor(value = '') { this.value = String(value ?? ''); Object.freeze(this); }
  append(...values) { return new Stringable(this.value + values.map((value) => String(value ?? '')).join('')); }
  prepend(...values) { return new Stringable(values.map((value) => String(value ?? '')).join('') + this.value); }
  trim(characters = null) { return new Stringable(characters == null ? this.value.trim() : trimChars(this.value, characters)); }
  lower() { return new Stringable(this.value.toLocaleLowerCase()); }
  upper() { return new Stringable(this.value.toLocaleUpperCase()); }
  title() { return new Stringable(this.value.toLocaleLowerCase().replace(/(^|[\s_-])([\p{L}\p{N}])/gu, (_all, prefix, letter) => `${prefix}${letter.toLocaleUpperCase()}`)); }
  camel() { const words = wordsOf(this.value); return new Stringable(words.map((word, index) => index ? capitalize(word) : word.toLocaleLowerCase()).join('')); }
  pascal() { return new Stringable(wordsOf(this.value).map(capitalize).join('')); }
  snake(delimiter = '_') { return new Stringable(wordsOf(this.value).map((word) => word.toLocaleLowerCase()).join(delimiter)); }
  kebab() { return this.snake('-'); }
  slug(separator = '-') { return new Stringable(this.value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, separator).replace(new RegExp(`${escapeRegex(separator)}+`, 'g'), separator).replace(new RegExp(`^${escapeRegex(separator)}|${escapeRegex(separator)}$`, 'g'), '').toLocaleLowerCase()); }
  headline() { return new Stringable(wordsOf(this.value).map(capitalize).join(' ')); }
  replace(search, replacement) { return new Stringable(this.value.replaceAll(search, replacement)); }
  replaceFirst(search, replacement) { return new Stringable(this.value.replace(search, replacement)); }
  limit(length = 100, ending = '…') { const points = [...this.value]; return new Stringable(points.length <= length ? this.value : `${points.slice(0, Math.max(0, length)).join('')}${ending}`); }
  before(search) { const index = this.value.indexOf(search); return new Stringable(index === -1 ? this.value : this.value.slice(0, index)); }
  after(search) { const index = this.value.indexOf(search); return new Stringable(index === -1 ? this.value : this.value.slice(index + String(search).length)); }
  contains(...needles) { return needles.flat().some((needle) => this.value.includes(String(needle))); }
  startsWith(...needles) { return needles.flat().some((needle) => this.value.startsWith(String(needle))); }
  endsWith(...needles) { return needles.flat().some((needle) => this.value.endsWith(String(needle))); }
  when(condition, callback) { if (!condition) return this; const result = callback(this); return result instanceof Stringable ? result : new Stringable(result); }
  tap(callback) { callback(this); return this; }
  length() { return [...this.value].length; }
  isEmpty() { return this.value.length === 0; }
  valueOf() { return this.value; }
  toJSON() { return this.value; }
  toString() { return this.value; }
}
function wordsOf(value) { return String(value).replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(/\s+/).filter(Boolean); }
function capitalize(value) { const points = [...String(value).toLocaleLowerCase()]; return points.length ? points[0].toLocaleUpperCase() + points.slice(1).join('') : ''; }
function escapeRegex(value) { return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function trimChars(value, characters) { const pattern = escapeRegex(characters); return value.replace(new RegExp(`^[${pattern}]+|[${pattern}]+$`, 'g'), ''); }
export function str(value = '') { return new Stringable(value); }
export default Stringable;

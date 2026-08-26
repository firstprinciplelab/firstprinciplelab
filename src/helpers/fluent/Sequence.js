'use strict';
export class Sequence {
  constructor(factory) { if (typeof factory !== 'function') throw new TypeError('Sequence requires an iterator factory.'); this.factory = factory; Object.freeze(this); }
  static from(iterable = []) { return iterable instanceof Sequence ? iterable : new Sequence(function* () { yield* iterable; }); }
  map(callback) { const source = this; return new Sequence(function* () { let index = 0; for (const value of source) yield callback(value, index++); }); }
  filter(callback) { const source = this; return new Sequence(function* () { let index = 0; for (const value of source) if (callback(value, index++)) yield value; }); }
  flatMap(callback) { const source = this; return new Sequence(function* () { let index = 0; for (const value of source) yield* callback(value, index++); }); }
  take(count) { const source = this; return new Sequence(function* () { let remaining = Math.max(0, Math.trunc(Number(count) || 0)); if (!remaining) return; for (const value of source) { yield value; if (!--remaining) break; } }); }
  skip(count) { const source = this; return new Sequence(function* () { let remaining = Math.max(0, Math.trunc(Number(count) || 0)); for (const value of source) { if (remaining) { remaining--; continue; } yield value; } }); }
  chunk(size) { const source = this; return new Sequence(function* () { const length = Math.max(1, Math.trunc(Number(size) || 1)); let buffer = []; for (const value of source) { buffer.push(value); if (buffer.length >= length) { yield buffer; buffer = []; } } if (buffer.length) yield buffer; }); }
  unique(selector = (value) => value) { const source = this; return new Sequence(function* () { const seen = new Set(); for (const value of source) { const key = selector(value); if (seen.has(key)) continue; seen.add(key); yield value; } }); }
  tap(callback) { const source = this; return new Sequence(function* () { let index = 0; for (const value of source) { callback(value, index++); yield value; } }); }
  reduce(callback, initial) { let accumulator = initial; let index = 0; let initialized = arguments.length > 1; for (const value of this) { if (!initialized) { accumulator = value; initialized = true; } else accumulator = callback(accumulator, value, index); index++; } return accumulator; }
  first(fallback = null) { for (const value of this) return value; return typeof fallback === 'function' ? fallback() : fallback; }
  count() { let count = 0; for (const _value of this) count++; return count; }
  toArray(limit = Infinity) { const maximum = limit === Infinity ? Infinity : Math.max(0, Math.trunc(Number(limit) || 0)); const output = []; for (const value of this) { if (output.length >= maximum) break; output.push(value); } return output; }
  [Symbol.iterator]() { return this.factory(); }
}
export function seq(iterable = []) { return Sequence.from(iterable); }
export default Sequence;

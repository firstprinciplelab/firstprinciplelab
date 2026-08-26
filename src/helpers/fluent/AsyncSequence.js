'use strict';
export class AsyncSequence {
  constructor(factory) { if (typeof factory !== 'function') throw new TypeError('AsyncSequence requires an iterator factory.'); this.factory = factory; Object.freeze(this); }
  static from(iterable = []) { if (iterable instanceof AsyncSequence) return iterable; return new AsyncSequence(async function* () { for await (const value of iterable) yield value; }); }
  map(callback) { const source = this; return new AsyncSequence(async function* () { let index = 0; for await (const value of source) yield await callback(value, index++); }); }
  filter(callback) { const source = this; return new AsyncSequence(async function* () { let index = 0; for await (const value of source) if (await callback(value, index++)) yield value; }); }
  flatMap(callback) { const source = this; return new AsyncSequence(async function* () { let index = 0; for await (const value of source) for await (const child of await callback(value, index++)) yield child; }); }
  take(count) { const source = this; return new AsyncSequence(async function* () { let remaining = Math.max(0, Math.trunc(Number(count) || 0)); if (!remaining) return; for await (const value of source) { yield value; if (!--remaining) break; } }); }
  tap(callback) { const source = this; return new AsyncSequence(async function* () { let index = 0; for await (const value of source) { await callback(value, index++); yield value; } }); }
  async reduce(callback, initial) { let accumulator = initial; let index = 0; let initialized = arguments.length > 1; for await (const value of this) { if (!initialized) { accumulator = value; initialized = true; } else accumulator = await callback(accumulator, value, index); index++; } return accumulator; }
  async first(fallback = null) { for await (const value of this) return value; return typeof fallback === 'function' ? await fallback() : fallback; }
  async toArray(limit = Infinity) { const maximum = limit === Infinity ? Infinity : Math.max(0, Math.trunc(Number(limit) || 0)); const output = []; for await (const value of this) { if (output.length >= maximum) break; output.push(value); } return output; }
  [Symbol.asyncIterator]() { return this.factory(); }
}
export function asyncSeq(iterable = []) { return AsyncSequence.from(iterable); }
export default AsyncSequence;

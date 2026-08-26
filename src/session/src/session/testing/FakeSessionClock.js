'use strict';

export class FakeSessionClock {
  constructor(value = Date.now()) { this.value = toTime(value); }
  now() { return this.value; }
  set(value) { this.value = toTime(value); return this; }
  advance(milliseconds) { this.value += Number(milliseconds) || 0; return this; }
  date() { return new Date(this.value); }
  valueOf() { return this.value; }
}
function toTime(value) { const number = value instanceof Date ? value.getTime() : Number(value); if (!Number.isFinite(number)) throw new TypeError('FakeSessionClock requires a finite timestamp.'); return Math.trunc(number); }
export default FakeSessionClock;

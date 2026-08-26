'use strict';

export class FakeSecurityClock {
  constructor(start = Date.now()) { this.value = Number(start); }
  now() { return this.value; }
  advance(ms) { this.value += Number(ms) || 0; return this.value; }
  set(value) { this.value = Number(value); return this.value; }
  date() { return new Date(this.value); }
}

export default FakeSecurityClock;

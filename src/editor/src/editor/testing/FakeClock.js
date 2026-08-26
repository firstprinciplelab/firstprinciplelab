'use strict';

export class FakeClock {
  constructor(start = '2026-01-01T00:00:00.000Z') {
    const parsed = start instanceof Date ? start.getTime() : Number.isFinite(Number(start)) ? Number(start) : new Date(start).getTime();
    this.time = Number.isFinite(parsed) ? parsed : Date.now();
  }

  now() {
    return this.time;
  }

  date() {
    return new Date(this.time);
  }

  iso() {
    return this.date().toISOString();
  }

  tick(milliseconds = 1) {
    this.time += Math.max(0, Number(milliseconds) || 0);
    return this.time;
  }

  set(value) {
    const next = value instanceof Date ? value.getTime() : Number.isFinite(Number(value)) ? Number(value) : new Date(value).getTime();
    if (!Number.isFinite(next)) throw new TypeError('FakeClock.set(value) requires a valid date or timestamp.');
    this.time = next;
    return this.time;
  }
}

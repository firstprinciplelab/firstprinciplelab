'use strict';
const UNITS = Object.freeze({ ms: 1, s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 });
export class Duration {
  constructor(milliseconds = 0) { const value = Number(milliseconds); if (!Number.isFinite(value)) throw new TypeError('Duration must be finite.'); this.milliseconds = Math.max(0, Math.trunc(value)); Object.freeze(this); }
  static parse(value, fallback = null, options = {}) {
    if (value instanceof Duration) return value;
    if (typeof value === 'number') return new Duration(value * (UNITS[options.numberUnit || 'ms'] || 1));
    const match = String(value ?? '').trim().match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w)$/i);
    return match ? new Duration(Number(match[1]) * UNITS[match[2].toLowerCase()]) : fallback instanceof Duration ? fallback : fallback == null ? null : new Duration(fallback);
  }
  add(value) { return new Duration(this.milliseconds + Duration.parse(value, new Duration(0)).milliseconds); }
  subtract(value) { return new Duration(Math.max(0, this.milliseconds - Duration.parse(value, new Duration(0)).milliseconds)); }
  seconds() { return this.milliseconds / 1_000; }
  minutes() { return this.milliseconds / 60_000; }
  hours() { return this.milliseconds / 3_600_000; }
  days() { return this.milliseconds / 86_400_000; }
  valueOf() { return this.milliseconds; }
  toJSON() { return this.milliseconds; }
  toString() { if (this.milliseconds % 604_800_000 === 0 && this.milliseconds) return `${this.milliseconds / 604_800_000}w`; if (this.milliseconds % 86_400_000 === 0 && this.milliseconds) return `${this.days()}d`; if (this.milliseconds % 3_600_000 === 0 && this.milliseconds) return `${this.hours()}h`; if (this.milliseconds % 60_000 === 0 && this.milliseconds) return `${this.minutes()}m`; if (this.milliseconds % 1_000 === 0 && this.milliseconds) return `${this.seconds()}s`; return `${this.milliseconds}ms`; }
}
export function duration(value, fallback = null, options = {}) { return Duration.parse(value, fallback, options); }
export function parseDurationMs(value, fallback = null, options = {}) { return Duration.parse(value, fallback == null ? null : new Duration(fallback), options)?.milliseconds ?? fallback; }
export default Duration;

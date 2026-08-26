'use strict';
const UNITS = Object.freeze({ b: 1, kb: 1_000, mb: 1_000_000, gb: 1_000_000_000, tb: 1_000_000_000_000, kib: 1_024, mib: 1_048_576, gib: 1_073_741_824, tib: 1_099_511_627_776 });
export class ByteSize {
  constructor(bytes = 0) { const value = Number(bytes); if (!Number.isSafeInteger(Math.trunc(value)) || value < 0) throw new TypeError('ByteSize must be a non-negative safe integer.'); this.bytes = Math.trunc(value); Object.freeze(this); }
  static parse(value, fallback = null, options = {}) {
    if (value instanceof ByteSize) return value;
    if (typeof value === 'number') return new ByteSize(value * (UNITS[options.numberUnit || 'b'] || 1));
    const match = String(value ?? '').trim().match(/^(\d+(?:\.\d+)?)\s*(b|kb|mb|gb|tb|kib|mib|gib|tib)$/i);
    return match ? new ByteSize(Number(match[1]) * UNITS[match[2].toLowerCase()]) : fallback instanceof ByteSize ? fallback : fallback == null ? null : new ByteSize(fallback);
  }
  add(value) { return new ByteSize(this.bytes + ByteSize.parse(value, new ByteSize(0)).bytes); }
  subtract(value) { return new ByteSize(Math.max(0, this.bytes - ByteSize.parse(value, new ByteSize(0)).bytes)); }
  format(options = {}) { const binary = options.binary !== false; const base = binary ? 1024 : 1000; const units = binary ? ['B', 'KiB', 'MiB', 'GiB', 'TiB'] : ['B', 'KB', 'MB', 'GB', 'TB']; let value = this.bytes; let index = 0; while (value >= base && index < units.length - 1) { value /= base; index++; } const precision = Math.max(0, Number(options.precision ?? 2)); return `${Number(value.toFixed(precision))} ${units[index]}`; }
  valueOf() { return this.bytes; }
  toJSON() { return this.bytes; }
  toString() { return this.format(); }
}
export function bytes(value, fallback = null, options = {}) { return ByteSize.parse(value, fallback, options); }
export function parseBytes(value, fallback = null, options = {}) { return ByteSize.parse(value, fallback == null ? null : new ByteSize(fallback), options)?.bytes ?? fallback; }
export default ByteSize;

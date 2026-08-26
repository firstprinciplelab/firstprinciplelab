'use strict';

// src/cache/support/duration.js

const UNIT_MS = Object.freeze({
  ms: 1,
  millisecond: 1,
  milliseconds: 1,
  s: 1_000,
  sec: 1_000,
  second: 1_000,
  seconds: 1_000,
  m: 60_000,
  min: 60_000,
  minute: 60_000,
  minutes: 60_000,
  h: 3_600_000,
  hr: 3_600_000,
  hour: 3_600_000,
  hours: 3_600_000,
  d: 86_400_000,
  day: 86_400_000,
  days: 86_400_000,
  w: 604_800_000,
  week: 604_800_000,
  weeks: 604_800_000,
});

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Parse a human duration into milliseconds.
 * Numbers keep RawNodeCache back-compat and are treated as seconds unless
 * `numberUnit: 'ms'` is explicitly passed.
 *
 * Supported examples: 250ms, 30s, 5m, 1h, 7d, 2w, "1h 30m".
 */
export function parseDurationMs(value, fallback = 0, options = {}) {
  if (value == null || value === '') return fallback;

  if (isFiniteNumber(value)) {
    return Math.max(0, Math.trunc(value * (options.numberUnit === 'ms' ? 1 : 1_000)));
  }

  if (typeof value === 'bigint') {
    return value <= 0n ? 0 : Number(value > BigInt(Number.MAX_SAFE_INTEGER) ? BigInt(Number.MAX_SAFE_INTEGER) : value);
  }

  const input = String(value).trim().toLowerCase();
  if (!input) return fallback;
  if (input === 'forever' || input === 'never' || input === 'infinite' || input === 'infinity') return 0;

  // Plain numeric strings preserve legacy semantics: seconds.
  if (/^\d+(?:\.\d+)?$/.test(input)) {
    return Math.max(0, Math.trunc(Number(input) * (options.numberUnit === 'ms' ? 1 : 1_000)));
  }

  let total = 0;
  const pattern = /(-?\d+(?:\.\d+)?)\s*([a-z]+)/g;
  let matched = false;
  let match;

  while ((match = pattern.exec(input))) {
    matched = true;
    const n = Number(match[1]);
    const unit = UNIT_MS[match[2]];
    if (!Number.isFinite(n) || !unit) return fallback;
    total += n * unit;
  }

  if (!matched) return fallback;
  return Math.max(0, Math.trunc(total));
}

export function parseDurationSeconds(value, fallback = 0) {
  return Math.ceil(parseDurationMs(value, fallback * 1_000) / 1_000);
}

export function parseJitterRatio(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.min(1, value > 1 ? value / 100 : value));
  const s = String(value).trim();
  if (!s) return fallback;
  if (s.endsWith('%')) {
    const n = Number(s.slice(0, -1));
    return Number.isFinite(n) ? Math.max(0, Math.min(1, n / 100)) : fallback;
  }
  const n = Number(s);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n > 1 ? n / 100 : n)) : fallback;
}

/**
 * Applies symmetric TTL jitter. For ttl=1000 and jitter=0.1, output is in
 * [900, 1100]. Jitter is intentionally not cryptographic; it only spreads load.
 */
export function applyTtlJitterMs(ttlMs, jitter, random = Math.random) {
  const base = Number(ttlMs);
  if (!Number.isFinite(base) || base <= 0) return 0;
  const ratio = parseJitterRatio(jitter, 0);
  if (ratio <= 0) return Math.trunc(base);
  const spread = base * ratio;
  const delta = ((typeof random === 'function' ? random() : Math.random()) * 2 - 1) * spread;
  return Math.max(1, Math.trunc(base + delta));
}

export function secondsFromMs(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.ceil(n / 1_000);
}

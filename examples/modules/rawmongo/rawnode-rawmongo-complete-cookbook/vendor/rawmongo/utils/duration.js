
'use strict';

// src/rawmongo/utils/duration.js

const UNITS = Object.freeze({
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
});

export function parseDurationMs(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));
  const raw = String(value).trim();
  if (/^\d+$/.test(raw)) return Number(raw);
  const match = raw.match(/^(\d+(?:\.\d+)?)\s*([a-zA-Z]+)$/);
  if (!match) return fallback;
  const amount = Number(match[1]);
  const unit = UNITS[match[2].toLowerCase()];
  if (!Number.isFinite(amount) || !unit) return fallback;
  return Math.max(0, Math.trunc(amount * unit));
}

export function parseDurationSeconds(value, fallback = 0) {
  return Math.ceil(parseDurationMs(value, fallback * 1000) / 1000);
}

export function nowMs() {
  if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

'use strict';

const MULTIPLIERS = Object.freeze({
  ms: 1,
  s: 1_000,
  sec: 1_000,
  secs: 1_000,
  second: 1_000,
  seconds: 1_000,
  m: 60_000,
  min: 60_000,
  mins: 60_000,
  minute: 60_000,
  minutes: 60_000,
  h: 3_600_000,
  hr: 3_600_000,
  hrs: 3_600_000,
  hour: 3_600_000,
  hours: 3_600_000,
  d: 86_400_000,
  day: 86_400_000,
  days: 86_400_000,
});

export function parseDurationMs(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number') return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : fallback;
  const input = String(value).trim().toLowerCase();
  if (/^\d+(?:\.\d+)?$/.test(input)) return Math.max(0, Math.trunc(Number(input)));
  const match = input.match(/^(\d+(?:\.\d+)?)\s*([a-z]+)$/i);
  if (!match || !MULTIPLIERS[match[2]]) return fallback;
  return Math.max(0, Math.trunc(Number(match[1]) * MULTIPLIERS[match[2]]));
}

export function parseRetryAfter(value, now = Date.now()) {
  if (value == null || value === '') return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, Math.trunc(seconds * 1_000));
  const date = Date.parse(String(value));
  return Number.isFinite(date) ? Math.max(0, date - now) : null;
}

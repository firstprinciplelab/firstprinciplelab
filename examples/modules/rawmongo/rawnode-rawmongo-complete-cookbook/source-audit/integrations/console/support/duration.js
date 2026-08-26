'use strict';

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
  hour: 3_600_000,
  hours: 3_600_000,
  d: 86_400_000,
  day: 86_400_000,
  days: 86_400_000,
});

export function parseDurationMs(value, fallback = 0, options = {}) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number') return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : fallback;
  const input = String(value).trim().toLowerCase();
  if (!input) return fallback;
  if (/^\d+(?:\.\d+)?$/.test(input)) {
    const scale = UNITS[options.numberUnit || 'ms'] || 1;
    return Math.max(0, Math.trunc(Number(input) * scale));
  }
  const match = /^(\d+(?:\.\d+)?)\s*([a-z]+)$/.exec(input);
  if (!match || !UNITS[match[2]]) return fallback;
  return Math.max(0, Math.trunc(Number(match[1]) * UNITS[match[2]]));
}

export function formatDurationMs(value) {
  const ms = Math.max(0, Number(value) || 0);
  if (ms < 1_000) return `${ms.toFixed(ms < 10 ? 2 : 0)}ms`;
  if (ms < 60_000) return `${(ms / 1_000).toFixed(2)}s`;
  if (ms < 3_600_000) return `${(ms / 60_000).toFixed(2)}m`;
  return `${(ms / 3_600_000).toFixed(2)}h`;
}

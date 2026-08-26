'use strict';

const UNITS = Object.freeze({
  ms: 1,
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
});

export function parseDuration(value, fallback = 0, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (value == null || value === '') return fallback;
  let milliseconds;
  if (typeof value === 'number') milliseconds = value;
  else {
    const text = String(value).trim().toLowerCase();
    const match = /^(-?(?:\d+\.?\d*|\.\d+))\s*(ms|s|m|h|d)?$/.exec(text);
    if (!match) return fallback;
    milliseconds = Number(match[1]) * UNITS[match[2] || 'ms'];
  }
  if (!Number.isFinite(milliseconds)) return fallback;
  const result = Math.trunc(milliseconds);
  return result >= min && result <= max ? result : fallback;
}

export function formatDuration(milliseconds) {
  const value = Number(milliseconds) || 0;
  if (value < 1_000) return `${Math.round(value)}ms`;
  if (value < 60_000) return `${(value / 1_000).toFixed(value < 10_000 ? 2 : 1)}s`;
  return `${(value / 60_000).toFixed(1)}m`;
}

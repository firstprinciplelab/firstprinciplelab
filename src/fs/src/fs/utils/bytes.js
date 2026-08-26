'use strict';

const SCALE = Object.freeze({
  b: 1,
  kb: 1000,
  mb: 1000 ** 2,
  gb: 1000 ** 3,
  tb: 1000 ** 4,
  kib: 1024,
  mib: 1024 ** 2,
  gib: 1024 ** 3,
  tib: 1024 ** 4,
});

export function parseBytes(value, fallback = 0, options = {}) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return fallback;
    return clamp(Math.trunc(value), options);
  }
  const match = /^\s*(\d+(?:\.\d+)?)\s*([kmgt]?i?b)?\s*$/i.exec(String(value));
  if (!match) return fallback;
  const amount = Number(match[1]);
  const multiplier = SCALE[String(match[2] || 'b').toLowerCase()] || 1;
  const bytes = amount * multiplier;
  return Number.isSafeInteger(Math.trunc(bytes)) ? clamp(Math.trunc(bytes), options) : fallback;
}

function clamp(value, options) {
  const minimum = Number.isSafeInteger(options.minimum) ? options.minimum : 0;
  const maximum = Number.isSafeInteger(options.maximum) ? options.maximum : Number.MAX_SAFE_INTEGER;
  return Math.min(maximum, Math.max(minimum, value));
}

export function formatBytes(value) {
  const bytes = parseBytes(value, 0);
  if (bytes < 1024) return `${bytes} B`;
  for (const [unit, scale] of [['TiB', 1024 ** 4], ['GiB', 1024 ** 3], ['MiB', 1024 ** 2], ['KiB', 1024]]) {
    if (bytes >= scale) return `${(bytes / scale).toFixed(bytes % scale === 0 ? 0 : 2)} ${unit}`;
  }
  return `${bytes} B`;
}

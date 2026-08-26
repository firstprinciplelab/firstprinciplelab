'use strict';

import { parse as parseAdvanced } from '../../color-functions/parse.js';
import { CSS } from '../../color-functions/tables.js';
import { ColorParseError } from '../../../foundation/errors.js';

const CACHE = new Map();
const MAX_CACHE = 1024;

function clampByte(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(255, Math.round(n))) : 0;
}

function clampAlpha(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 1;
}

function toPublicRgb(value) {
  return {
    space: 'rgb',
    r: clampByte(Number(value.r) * 255),
    g: clampByte(Number(value.g) * 255),
    b: clampByte(Number(value.b) * 255),
    a: clampAlpha(value.a),
  };
}

function cacheSet(key, value) {
  CACHE.set(key, value);
  if (CACHE.size > MAX_CACHE) CACHE.delete(CACHE.keys().next().value);
  return value;
}

function normalizeObject(input) {
  if (Array.isArray(input) && input.length >= 3) {
    return { r: input[0], g: input[1], b: input[2], a: input[3] ?? 1 };
  }
  if (ArrayBuffer.isView(input) && input.length >= 3) {
    return { r: input[0], g: input[1], b: input[2], a: input[3] ?? 1 };
  }
  return input;
}

function parseColor(input, options = {}) {
  const strict = options.strict === true;
  const normalizedInput = normalizeObject(input);
  const cacheKey = typeof normalizedInput === 'string' ? normalizedInput.trim().toLowerCase() : null;
  if (cacheKey && CACHE.has(cacheKey)) return CACHE.get(cacheKey);

  try {
    const parsed = parseAdvanced(normalizedInput);
    const result = Object.freeze(toPublicRgb(parsed));
    if (cacheKey) cacheSet(cacheKey, result);
    return result;
  } catch (cause) {
    if (!strict) {
      const fallback = Object.freeze({ space: 'rgb', r: 0, g: 0, b: 0, a: 1 });
      if (cacheKey) cacheSet(cacheKey, fallback);
      return fallback;
    }
    throw new ColorParseError(`Unable to parse color: ${String(input)}`, {
      cause,
      details: { input },
    });
  }
}

function clearColorCache() {
  CACHE.clear();
}

const NAMED = Object.freeze(Object.fromEntries(
  Object.entries(CSS).map(([name, value]) => {
    try {
      const parsed = parseAdvanced(value);
      return [name, [clampByte(parsed.r * 255), clampByte(parsed.g * 255), clampByte(parsed.b * 255)]];
    } catch {
      return [name, [0, 0, 0]];
    }
  })
));

export { parseColor, clearColorCache, NAMED };
export default { parseColor, clearColorCache, NAMED };

'use strict';

import detect from '../detect/index.js';
import parse from '../parse/index.js';

function clampByte(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.min(255, Math.round(number))) : 0;
}

export function getColorLevel(stream = process.stdout) {
  return detect.level({ stream });
}

export function parseHex(value) {
  const parsed = parse.parseColor(value, { strict: true });
  return { r: parsed.r, g: parsed.g, b: parsed.b, a: parsed.a };
}

export function rgb(red, green, blue, options = {}) {
  const r = clampByte(red);
  const g = clampByte(green);
  const b = clampByte(blue);
  const stream = options.stream || process.stdout;

  return (value) => {
    const text = String(value ?? '');
    return getColorLevel(stream) === 0 ? text : `\x1b[38;2;${r};${g};${b}m${text}\x1b[39m`;
  };
}

export default Object.freeze({ getColorLevel, parseHex, rgb });

'use strict';

import { JWTConfigurationError } from './errors.js';

const MULTIPLIERS = Object.freeze({ ms: 0.001, s: 1, m: 60, h: 3600, d: 86400, w: 604800, y: 31536000 });

export function parseTimespan(value, options = {}) {
  const name = options.name || 'Timespan';
  const allowNegative = options.allowNegative === true;
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (!allowNegative && value < 0) throw new JWTConfigurationError(`${name} must be >= 0`);
    return Math.trunc(value);
  }
  if (typeof value !== 'string') {
    throw new JWTConfigurationError(`${name} must be seconds or a duration such as "15m"`);
  }
  const match = /^\s*(-?\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w|y)?\s*$/.exec(value);
  if (!match) throw new JWTConfigurationError(`Invalid ${name.toLowerCase()} format: ${value}`);
  const number = Number(match[1]);
  if (!Number.isFinite(number) || (!allowNegative && number < 0)) {
    throw new JWTConfigurationError(`Invalid ${name.toLowerCase()} value: ${value}`);
  }
  return Math.trunc(number * MULTIPLIERS[match[2] || 's']);
}

export function secondsNow(clockTimestamp) {
  return Number.isFinite(clockTimestamp) ? Math.floor(clockTimestamp) : Math.floor(Date.now() / 1000);
}

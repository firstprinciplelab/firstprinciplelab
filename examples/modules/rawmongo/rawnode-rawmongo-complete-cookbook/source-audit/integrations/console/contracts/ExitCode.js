'use strict';

export const ExitCode = Object.freeze({
  SUCCESS: 0,
  FAILURE: 1,
  INVALID_USAGE: 2,
  CONFIGURATION: 3,
  UNAVAILABLE: 4,
  DENIED: 5,
  DEGRADED: 6,
  INTERNAL: 70,
  TIMEOUT: 124,
  INTERRUPTED: 130,
  TERMINATED: 143,
});

export function normalizeExitCode(value, fallback = ExitCode.SUCCESS) {
  const code = Number(value);
  return Number.isInteger(code) && code >= 0 && code <= 255 ? code : fallback;
}

export function exitStatus(code) {
  const value = normalizeExitCode(code, ExitCode.FAILURE);
  if (value === ExitCode.SUCCESS) return 'succeeded';
  if (value === ExitCode.DEGRADED) return 'degraded';
  if (value === ExitCode.TIMEOUT) return 'timed-out';
  if (value === ExitCode.INTERRUPTED || value === ExitCode.TERMINATED) return 'cancelled';
  return 'failed';
}

export default ExitCode;

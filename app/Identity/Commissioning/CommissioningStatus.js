'use strict';

export const COMMISSIONING_STATUS = Object.freeze({
  PASS: 'PASS',
  FAIL: 'FAIL',
  BLOCKED: 'BLOCKED',
  WARN: 'WARN',
  SKIPPED: 'SKIPPED',
});

export const TERMINAL_FAILURE_STATUSES = Object.freeze(
  new Set([COMMISSIONING_STATUS.FAIL, COMMISSIONING_STATUS.BLOCKED]),
);

export function normalizeStatus(status) {
  const value = String(status || '').trim().toUpperCase();
  if (!Object.hasOwn(COMMISSIONING_STATUS, value)) {
    throw new TypeError(`Unsupported commissioning status: ${status}`);
  }
  return COMMISSIONING_STATUS[value];
}

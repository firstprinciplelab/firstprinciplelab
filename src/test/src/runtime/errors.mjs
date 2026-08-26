'use strict';

export class RawNodeTestError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = this.constructor.name;
    this.code = options.code || 'RNT_ERROR';
    this.details = options.details || null;
  }
}

export class ConfigurationError extends RawNodeTestError {
  constructor(message, options = {}) { super(message, { code: 'RNT_CONFIGURATION_ERROR', ...options }); }
}
export class TestFailure extends RawNodeTestError {
  constructor(message, options = {}) { super(message, { code: 'RNT_TEST_FAILURE', ...options }); }
}
export class HookFailure extends RawNodeTestError {
  constructor(message, options = {}) { super(message, { code: 'RNT_HOOK_FAILURE', ...options }); }
}
export class TimeoutFailure extends RawNodeTestError {
  constructor(message, options = {}) { super(message, { code: 'RNT_TIMEOUT', ...options }); }
}
export class WorkerFailure extends RawNodeTestError {
  constructor(message, options = {}) { super(message, { code: 'RNT_WORKER_FAILURE', ...options }); }
}
export class SnapshotFailure extends RawNodeTestError {
  constructor(message, options = {}) { super(message, { code: 'RNT_SNAPSHOT_FAILURE', ...options }); }
}
export class AssertionError extends TestFailure {
  constructor(message, options = {}) {
    super(message, { code: 'RNT_ASSERTION_FAILURE', ...options });
    this.actual = options.actual;
    this.expected = options.expected;
    this.matcher = options.matcher;
    this.diff = options.diff;
  }
}

export function serializeError(error, { includeStack = true, maxDepth = 8 } = {}, depth = 0) {
  if (!error) return null;
  if (depth >= maxDepth) return { name: 'Error', message: '[cause depth exceeded]' };
  if (typeof error !== 'object') return { name: typeof error, message: String(error) };
  const output = {
    name: error.name || 'Error',
    message: error.message || String(error),
    code: error.code,
    details: error.details,
  };
  if (includeStack && error.stack) output.stack = String(error.stack);
  if ('actual' in error) output.actual = error.actual;
  if ('expected' in error) output.expected = error.expected;
  if ('matcher' in error) output.matcher = error.matcher;
  if ('diff' in error) output.diff = error.diff;
  if (error.cause) output.cause = serializeError(error.cause, { includeStack, maxDepth }, depth + 1);
  if (Array.isArray(error.errors)) output.errors = error.errors.map((item) => serializeError(item, { includeStack, maxDepth }, depth + 1));
  return output;
}

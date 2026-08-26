'use strict';

function redactDetails(value, depth = 0, seen = new WeakSet()) {
  if (value == null || typeof value !== 'object') return value;
  if (depth > 8 || seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `[bytes:${value.byteLength}]`;
  if (value instanceof Error) return { name: value.name, code: value.code || null, message: value.message };
  if (Array.isArray(value)) return value.slice(0, 128).map((entry) => redactDetails(entry, depth + 1, seen));
  const output = {};
  for (const [key, child] of Object.entries(value)) {
    if (/password|secret|token|credential|authorization|cookie|private.?key/i.test(key)) output[key] = '[redacted]';
    else output[key] = redactDetails(child, depth + 1, seen);
  }
  return output;
}

export class CacheError extends Error {
  constructor(message = 'RawNode cache operation failed.', options = {}) {
    super(String(message), options.cause === undefined ? undefined : { cause: options.cause });
    this.name = options.name || new.target.name || 'CacheError';
    this.code = options.code || 'CACHE_ERROR';
    this.store = options.store;
    this.operation = options.operation;
    this.retryable = options.retryable === true;
    this.stage = options.stage;
    this.committed = options.committed;
    this.details = options.details === undefined ? undefined : options.details;
    if (options.cause !== undefined && this.cause === undefined) this.cause = options.cause;
    Error.captureStackTrace?.(this, new.target);
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      store: this.store,
      operation: this.operation,
      retryable: this.retryable,
      stage: this.stage,
      committed: this.committed,
      details: redactDetails(this.details),
      cause: this.cause instanceof Error
        ? { name: this.cause.name, code: this.cause.code || null, message: this.cause.message }
        : undefined,
    };
  }
}

function subclass(name, code, defaults = {}) {
  return class extends CacheError {
    constructor(message, options = {}) {
      super(message || defaults.message || 'RawNode cache operation failed.', {
        ...defaults,
        ...options,
        name,
        code: options.code || code,
      });
    }
  };
}

export class CacheConfigurationError extends CacheError {
  constructor(message = 'Cache configuration is invalid.', options = {}) {
    super(message, { ...options, name: 'CacheConfigurationError', code: options.code || 'CACHE_CONFIGURATION_ERROR' });
  }
}

export class CacheClosedError extends CacheError {
  constructor(operation = 'operation', options = {}) {
    const label = String(operation || 'operation');
    super(`Cache is closed; [${label}] cannot be performed.`, {
      ...options,
      name: 'CacheClosedError',
      code: options.code || 'CACHE_CLOSED',
      operation: options.operation || label,
    });
  }
}

export class CacheKeyError extends CacheError {
  constructor(message = 'Cache key is invalid.', options = {}) {
    super(message, { ...options, name: 'CacheKeyError', code: options.code || 'CACHE_KEY_INVALID' });
  }
}

export class CacheValueTooLargeError extends CacheError {
  constructor(actual, maximum, options = {}) {
    const numeric = Number.isFinite(Number(actual)) && Number.isFinite(Number(maximum));
    const message = numeric
      ? `Cache value exceeds the configured limit (${Number(actual)} > ${Number(maximum)} bytes).`
      : String(actual || 'Cache value exceeds the configured limit.');
    super(message, {
      ...options,
      name: 'CacheValueTooLargeError',
      code: options.code || 'CACHE_VALUE_TOO_LARGE',
      details: numeric ? { ...(options.details || {}), actual: Number(actual), maximum: Number(maximum) } : options.details,
    });
  }
}

export class CacheSerializationError extends CacheError {
  constructor(message = 'Cache serialization failed.', options = {}) {
    super(message, { ...options, name: 'CacheSerializationError', code: options.code || 'CACHE_SERIALIZATION_ERROR' });
  }
}

export class CacheCorruptionError extends CacheError {
  constructor(message = 'Cache entry is corrupt.', options = {}) {
    super(message, { ...options, name: 'CacheCorruptionError', code: options.code || 'CACHE_CORRUPTION', retryable: options.retryable ?? false });
  }
}

export class CacheL2UnavailableError extends CacheError {
  constructor(message = 'Cache L2 is unavailable.', options = {}) {
    super(message, { ...options, name: 'CacheL2UnavailableError', code: options.code || 'CACHE_L2_UNAVAILABLE', retryable: options.retryable ?? true });
  }
}

export class CacheConsistencyError extends CacheError {
  constructor(message = 'Cache consistency requirement could not be satisfied.', options = {}) {
    super(message, { ...options, name: 'CacheConsistencyError', code: options.code || 'CACHE_CONSISTENCY_ERROR', retryable: options.retryable ?? true });
  }
}

export class CacheQueueOverflowError extends CacheError {
  constructor(message = 'Cache queue capacity was exceeded.', options = {}) {
    super(message, { ...options, name: 'CacheQueueOverflowError', code: options.code || 'CACHE_QUEUE_OVERFLOW', retryable: options.retryable ?? true });
  }
}

export class CacheOperationAbortedError extends CacheError {
  constructor(message = 'Cache operation was aborted.', options = {}) {
    super(message, { ...options, name: 'CacheOperationAbortedError', code: options.code || 'CACHE_OPERATION_ABORTED', retryable: options.retryable ?? true });
  }
}

export class CacheOperationTimeoutError extends CacheError {
  constructor(message = 'Cache operation exceeded its deadline.', options = {}) {
    super(message, { ...options, name: 'CacheOperationTimeoutError', code: options.code || 'CACHE_OPERATION_TIMEOUT', retryable: options.retryable ?? true });
  }
}

export const CacheCodecError = subclass('CacheCodecError', 'CACHE_CODEC_ERROR');
export const CacheExtensionError = subclass('CacheExtensionError', 'CACHE_EXTENSION_ERROR');

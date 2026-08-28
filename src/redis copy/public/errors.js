'use strict';

/**
 * Base error for every public RawNode Redis failure.
 *
 * The delivery field answers the most important retry question:
 * - not_admitted: never entered a transport queue
 * - queued_offline: retained locally but not written
 * - not_written: rejected before any socket write
 * - possibly_written: bytes may have reached Redis
 * - reply_received: Redis replied (success or error)
 */
export class RawNodeRedisError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || 'RawNodeRedisError';
    this.code = options.code || 'REDIS_CLIENT_ERROR';
    this.command = options.command;
    this.pending = options.pending;
    this.fatal = options.fatal === true;
    this.delivery = options.delivery;
    this.ambiguous = options.ambiguous === true || options.delivery === 'possibly_written';
    this.retryable = options.retryable === true;
    this.details = options.details || null;
    this.status = options.status;
    this.node = options.node;
    this.slot = options.slot;
    this.routeHistory = options.routeHistory;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      command: this.command,
      fatal: this.fatal,
      delivery: this.delivery,
      ambiguous: this.ambiguous,
      retryable: this.retryable,
      status: this.status,
      node: this.node,
      slot: this.slot,
      details: this.details,
      routeHistory: this.routeHistory,
    };
  }
}

export class RedisConfigurationError extends RawNodeRedisError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisConfigurationError', code: options.code || 'REDIS_CONFIG_INVALID' });
  }
}

export class RedisCommandError extends RawNodeRedisError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisCommandError', code: options.code || 'REDIS_COMMAND_ERROR' });
  }
}

export class RedisCommandPolicyError extends RedisCommandError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisCommandPolicyError', code: options.code || 'REDIS_COMMAND_DENIED' });
  }
}

export class RedisTimeoutError extends RedisCommandError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisTimeoutError', code: options.code || 'REDIS_COMMAND_TIMEOUT' });
  }
}

export class RedisAbortError extends RedisCommandError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisAbortError', code: options.code || 'REDIS_COMMAND_ABORTED' });
  }
}

export class RedisDeliveryError extends RedisCommandError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      name: 'RedisDeliveryError',
      code: options.code || 'REDIS_DELIVERY_ERROR',
      ambiguous: options.ambiguous === true || options.delivery === 'possibly_written',
    });
  }
}

export class RedisTopologyError extends RawNodeRedisError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisTopologyError', code: options.code || 'REDIS_TOPOLOGY_ERROR' });
  }
}

export class RedisPoolError extends RawNodeRedisError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisPoolError', code: options.code || 'REDIS_POOL_ERROR' });
  }
}

export class RedisDoctorError extends RawNodeRedisError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RedisDoctorError', code: options.code || 'REDIS_DOCTOR_ERROR' });
  }
}

export function wrapRedisError(error, options = {}) {
  if (error instanceof RawNodeRedisError) {
    if (options.delivery !== undefined && error.delivery === undefined) error.delivery = options.delivery;
    if (options.command !== undefined && error.command === undefined) error.command = options.command;
    if (options.retryable !== undefined && error.retryable === false) error.retryable = options.retryable === true;
    if (options.delivery === 'possibly_written') error.ambiguous = true;
    return error;
  }

  return new RawNodeRedisError(error?.message || String(error), {
    ...options,
    code: options.code || error?.code || 'REDIS_CLIENT_ERROR',
    cause: error,
  });
}

export function deliveryError(message, delivery, options = {}) {
  return new RedisDeliveryError(message, {
    ...options,
    delivery,
    ambiguous: delivery === 'possibly_written',
  });
}

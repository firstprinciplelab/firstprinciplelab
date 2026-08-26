'use strict';

// src/session/errors.js
// Stable, typed error surface for application code, diagnostics, and operations.

export class SessionError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || new.target.name || 'SessionError';
    this.code = options.code || 'SESSION_ERROR';
    this.details = options.details && typeof options.details === 'object' ? { ...options.details } : Object.create(null);
    this.retryable = options.retryable === true;
    this.delivery = options.delivery || 'notAdmitted';
    this.httpStatus = Number.isInteger(options.httpStatus) ? options.httpStatus : 500;
    this.expose = options.expose === true;
    this.securitySensitive = options.securitySensitive === true;
    if (options.store) this.store = options.store;
    if (options.operation) this.operation = options.operation;
    if (options.sessionFingerprint) this.sessionFingerprint = options.sessionFingerprint;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.expose ? this.message : undefined,
      retryable: this.retryable,
      delivery: this.delivery,
      httpStatus: this.httpStatus,
      details: this.details,
    };
  }
}

export class SessionContextUnavailableError extends SessionError {
  constructor(message = 'No active RawNode session context is available.', options = {}) {
    super(message, {
      ...options,
      code: options.code || 'SESSION_CONTEXT_UNAVAILABLE',
      httpStatus: 500,
    });
  }
}

export class SessionConfigurationError extends SessionError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'SESSION_CONFIGURATION_ERROR', httpStatus: 500 });
  }
}

export class SessionLoadError extends SessionError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'SESSION_LOAD_ERROR', operation: 'load' });
  }
}

export class SessionCommitError extends SessionError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'SESSION_COMMIT_ERROR', operation: 'commit' });
  }
}

export class SessionConflictError extends SessionCommitError {
  constructor(sessionId, expectedVersion, actualVersion, options = {}) {
    super(`Session write conflict for '${sessionId}'.`, {
      ...options,
      code: options.code || 'SESSION_CONFLICT',
      httpStatus: 409,
      retryable: options.retryable !== false,
      expose: false,
      details: {
        ...(options.details || {}),
        expectedVersion,
        actualVersion,
      },
    });
    this.sessionId = sessionId;
    this.expectedVersion = expectedVersion;
    this.actualVersion = actualVersion;
  }
}

export class SessionLateMutationError extends SessionCommitError {
  constructor(message = 'Session was mutated after response headers were committed.', options = {}) {
    super(message, { ...options, code: options.code || 'SESSION_LATE_MUTATION', httpStatus: 500 });
  }
}

export class SessionCookieError extends SessionError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'SESSION_COOKIE_ERROR', httpStatus: 400 });
  }
}

export class SessionTokenError extends SessionError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'SESSION_TOKEN_ERROR', httpStatus: 400, securitySensitive: true });
  }
}

export class SessionTokenExpiredError extends SessionTokenError {
  constructor(options = {}) {
    super('Session token has expired.', { ...options, code: options.code || 'SESSION_TOKEN_EXPIRED' });
  }
}

export class SessionTokenAudienceError extends SessionTokenError {
  constructor(options = {}) {
    super('Session token audience does not match this application.', { ...options, code: options.code || 'SESSION_TOKEN_AUDIENCE_MISMATCH' });
  }
}

export class SessionRecordCorruptionError extends SessionLoadError {
  constructor(message = 'Session record is corrupted or cannot be decoded.', options = {}) {
    super(message, { ...options, code: options.code || 'SESSION_RECORD_CORRUPTED', securitySensitive: true });
  }
}

export class SessionStoreUnavailableError extends SessionError {
  constructor(message = 'Session store is unavailable.', options = {}) {
    super(message, { ...options, code: 'SESSION_STORE_UNAVAILABLE', retryable: true, httpStatus: 503 });
  }
}

export class SessionCommitAmbiguousError extends SessionCommitError {
  constructor(message = 'The session write outcome is unknown.', options = {}) {
    super(message, { ...options, code: options.code || 'SESSION_COMMIT_AMBIGUOUS', delivery: 'outcomeUnknown', retryable: false });
  }
}

export class SessionRevokedError extends SessionLoadError {
  constructor(message = 'Session has been revoked.', options = {}) {
    super(message, { ...options, code: options.code || 'SESSION_REVOKED', httpStatus: 401, expose: true, securitySensitive: true });
  }
}

export class SessionBackpressureError extends SessionCommitError {
  constructor(message = 'Session commit queue is at capacity.', options = {}) {
    super(message, { ...options, code: options.code || 'SESSION_BACKPRESSURE', retryable: true, httpStatus: 503 });
  }
}

export class SessionSerializationError extends SessionError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'SESSION_SERIALIZATION_ERROR', httpStatus: 400 });
  }
}

export function normalizeSessionError(error, defaults = {}) {
  if (error instanceof SessionError) return error;
  return new SessionError(error?.message || String(error), {
    ...defaults,
    cause: error,
    code: error?.code || defaults.code || 'SESSION_ERROR',
    retryable: defaults.retryable === true,
    delivery: error?.delivery || defaults.delivery,
  });
}

export class SessionTokenPurposeError extends SessionTokenError {
  constructor(message = 'Session token purpose does not match this operation.', options = {}) {
    super(message, { ...options, code: options.code || 'SESSION_TOKEN_PURPOSE_MISMATCH' });
  }
}

export class SessionAbortError extends SessionError {
  constructor(message = 'Session operation was aborted.', options = {}) {
    super(message, {
      ...options,
      code: options.code || 'SESSION_OPERATION_ABORTED',
      retryable: options.retryable !== false,
      httpStatus: options.httpStatus || 503,
    });
  }
}

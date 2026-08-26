'use strict';

/**
 * Structured Auth errors for framework middleware, APIs, and diagnostics.
 * These classes intentionally carry safe metadata only. Do not attach raw
 * tokens, passwords, cookies, MFA secrets, or password hashes.
 */
export class AuthError extends Error {
  constructor(message = 'Authentication error.', options = {}) {
    super(message);
    this.name = options.name || this.constructor.name;
    this.code = options.code || 'AUTH_ERROR';
    this.status = Number.isInteger(options.status) ? options.status : 500;
    this.guard = options.guard || null;
    this.reason = options.reason || null;
    this.details = sanitizeDetails(options.details || null);
    this.redirectTo = options.redirectTo || null;
    this.headers = options.headers || null;
    this.cause = options.cause;
  }

  toJSON() {
    return {
      error: this.name,
      code: this.code,
      message: this.message,
      status: this.status,
      guard: this.guard,
      reason: this.reason,
      details: this.details,
    };
  }
}

export class AuthenticationException extends AuthError {
  constructor(message = 'Unauthenticated.', options = {}) {
    super(message, {
      ...options,
      code: options.code || 'AUTH_UNAUTHENTICATED',
      status: options.status || 401,
      name: 'AuthenticationException',
    });
  }
}

export class InvalidCredentialsException extends AuthenticationException {
  constructor(message = 'Invalid credentials.', options = {}) {
    super(message, {
      ...options,
      code: options.code || 'AUTH_INVALID_CREDENTIALS',
      reason: options.reason || 'invalid_credentials',
    });
  }
}

export class TooManyAttemptsException extends AuthenticationException {
  constructor(message = 'Too many authentication attempts.', options = {}) {
    super(message, {
      ...options,
      code: options.code || 'AUTH_TOO_MANY_ATTEMPTS',
      status: options.status || 429,
      reason: options.reason || 'rate_limited',
      headers: {
        ...(options.retryAfter ? { 'Retry-After': String(options.retryAfter) } : {}),
        ...(options.headers || {}),
      },
    });
    this.retryAfter = options.retryAfter || 0;
  }
}

export class AuthorizationException extends AuthError {
  constructor(message = 'This action is unauthorized.', options = {}) {
    super(message, {
      ...options,
      code: options.code || 'AUTH_FORBIDDEN',
      status: options.status || 403,
      name: 'AuthorizationException',
    });
    this.ability = options.ability || null;
  }
}

export class MfaRequiredException extends AuthenticationException {
  constructor(message = 'Multi-factor authentication is required.', options = {}) {
    super(message, {
      ...options,
      code: options.code || 'AUTH_MFA_REQUIRED',
      status: options.status || 423,
      reason: options.reason || 'mfa_required',
      name: 'MfaRequiredException',
    });
    this.challengeId = options.challengeId || null;
  }
}

export class AuthConfigurationException extends AuthError {
  constructor(message = 'Auth configuration error.', options = {}) {
    super(message, {
      ...options,
      code: options.code || 'AUTH_CONFIGURATION_ERROR',
      status: options.status || 500,
      name: 'AuthConfigurationException',
    });
  }
}


export class AuthContextException extends AuthError {
  constructor(message = 'Authentication request context error.', options = {}) {
    super(message, {
      ...options,
      code: options.code || 'AUTH_CONTEXT_ERROR',
      status: options.status || 500,
      name: options.name || 'AuthContextException',
    });
  }
}

export class AuthContextClosedException extends AuthContextException {
  constructor(message = 'Authentication request context is closed.', options = {}) {
    super(message, {
      ...options,
      code: options.code || 'AUTH_CONTEXT_CLOSED',
      name: 'AuthContextClosedException',
    });
  }
}

export class AuthResolutionTimeoutException extends AuthContextException {
  constructor(message = 'Authentication resolution timed out.', options = {}) {
    super(message, {
      ...options,
      code: options.code || 'AUTH_RESOLUTION_TIMEOUT',
      status: options.status || 503,
      name: 'AuthResolutionTimeoutException',
    });
  }
}

export class AuthGuardLimitException extends AuthContextException {
  constructor(message = 'Authentication guard limit exceeded.', options = {}) {
    super(message, {
      ...options,
      code: options.code || 'AUTH_GUARD_LIMIT_EXCEEDED',
      status: options.status || 500,
      name: 'AuthGuardLimitException',
    });
  }
}

const SECRETISH = /password|secret|token|cookie|authorization|hash|pepper|key|mfa|totp|recovery/i;

export function sanitizeDetails(value, depth = 0) {
  if (value == null) return null;
  if (depth > 3) return '[truncated]';
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => sanitizeDetails(v, depth + 1));

  const out = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = SECRETISH.test(key) ? '[redacted]' : sanitizeDetails(item, depth + 1);
  }
  return out;
}

export function isAuthError(err) {
  return err instanceof AuthError || (err && typeof err === 'object' && String(err.code || '').startsWith('AUTH_'));
}



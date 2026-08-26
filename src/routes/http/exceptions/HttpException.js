'use strict';

/**
 * RawNode HTTP exception contract.
 *
 * Design goals:
 * - zero dependencies
 * - sync-safe construction
 * - framework-neutral shape usable by Kernel, middleware, controllers, jobs
 * - RFC7807-friendly `toProblem()` output
 */
export class HttpException extends Error {
  constructor(status = 500, message = '', options = {}) {
    const normalizedStatus = normalizeStatus(status, 500);
    super(message || defaultMessageFor(normalizedStatus), options.cause ? { cause: options.cause } : undefined);

    this.name = options.name || new.target.name || 'HttpException';
    this.status = normalizedStatus;
    this.statusCode = normalizedStatus;
    this.code = options.code || `HTTP_${normalizedStatus}`;
    this.headers = normalizeHeaders(options.headers);
    this.details = options.details ?? null;
    this.expose = options.expose ?? normalizedStatus < 500;
    this.type = options.type || `about:blank`;
    this.title = options.title || defaultMessageFor(normalizedStatus);
  }

  toJSON({ debug = false } = {}) {
    const out = {
      error: this.name,
      code: this.code,
      message: this.expose || debug ? this.message : defaultMessageFor(this.status),
      status: this.status,
    };

    if (this.details != null && (this.expose || debug)) out.details = this.details;
    if (debug && this.stack) out.stack = this.stack;
    return out;
  }

  toProblem({ debug = false, instance = undefined } = {}) {
    const problem = {
      type: this.type,
      title: this.title || defaultMessageFor(this.status),
      status: this.status,
      detail: this.expose || debug ? this.message : defaultMessageFor(this.status),
    };

    if (instance) problem.instance = instance;
    if (this.code) problem.code = this.code;
    if (this.details != null && (this.expose || debug)) problem.details = this.details;
    if (debug && this.stack) problem.stack = this.stack;
    return problem;
  }
}

export class BadRequestException extends HttpException {
  constructor(message = 'Bad Request', options = {}) {
    super(400, message, { code: 'HTTP_BAD_REQUEST', ...options });
  }
}

export class ValidationException extends HttpException {
  constructor(errors = {}, message = 'The given data was invalid.', options = {}) {
    super(422, message, {
      code: 'HTTP_VALIDATION_FAILED',
      details: errors,
      ...options,
    });
    this.errors = errors;
  }
}

export class AuthenticationException extends HttpException {
  constructor(message = 'Unauthenticated.', options = {}) {
    super(401, message, {
      code: 'HTTP_UNAUTHENTICATED',
      headers: { 'WWW-Authenticate': 'Bearer' },
      ...options,
    });
  }
}

export class AuthorizationException extends HttpException {
  constructor(message = 'This action is unauthorized.', options = {}) {
    super(403, message, { code: 'HTTP_UNAUTHORIZED_ACTION', ...options });
  }
}

export class NotFoundException extends HttpException {
  constructor(message = 'Not Found', options = {}) {
    super(404, message, { code: 'HTTP_NOT_FOUND', ...options });
  }
}

export class MethodNotAllowedException extends HttpException {
  constructor(message = 'Method Not Allowed', options = {}) {
    super(405, message, { code: 'HTTP_METHOD_NOT_ALLOWED', ...options });
  }
}

export class TooManyRequestsException extends HttpException {
  constructor(message = 'Too Many Requests', options = {}) {
    const retryAfter = options.retryAfter ?? options.retryAfterSeconds;
    const headers = { ...(options.headers || {}) };
    if (retryAfter != null && headers['Retry-After'] == null) headers['Retry-After'] = String(retryAfter);

    super(429, message, {
      code: 'HTTP_TOO_MANY_REQUESTS',
      ...options,
      headers,
      details: options.details ?? (retryAfter == null ? null : { retryAfter }),
    });
  }
}

/**
 * Back-compatible throttle exception alias used by route middleware and older code.
 * Accepts either:
 *   new ThrottleException(60)
 *   new ThrottleException(60, 'Slow down')
 *   new ThrottleException({ retryAfter: 60, message: 'Slow down' })
 */
export class ThrottleException extends TooManyRequestsException {
  constructor(retryAfter = null, message = 'Too Many Requests', options = {}) {
    if (retryAfter && typeof retryAfter === 'object') {
      options = retryAfter;
      retryAfter = options.retryAfter ?? options.retryAfterSeconds ?? null;
      message = options.message || message;
    }

    super(message, {
      ...options,
      retryAfter,
      retryAfterSeconds: retryAfter,
      code: options.code || 'HTTP_THROTTLED',
    });
  }
}

export class PayloadTooLargeException extends HttpException {
  constructor(message = 'Payload Too Large', options = {}) {
    super(413, message, { code: 'HTTP_PAYLOAD_TOO_LARGE', ...options });
  }
}

export function isHttpException(error) {
  return !!error && typeof error === 'object' && Number.isInteger(error.statusCode || error.status);
}

export function toHttpException(error, fallbackStatus = 500) {
  if (error instanceof HttpException) return error;

  const status = normalizeStatus(error?.statusCode ?? error?.status, fallbackStatus);
  return new HttpException(status, error?.message || defaultMessageFor(status), {
    name: error?.name || 'Error',
    code: error?.code || `HTTP_${status}`,
    headers: error?.headers,
    details: error?.details ?? error?.errors ?? null,
    cause: error,
    expose: error?.expose ?? status < 500,
  });
}

function normalizeStatus(status, fallback) {
  const n = Number(status);
  if (!Number.isInteger(n) || n < 100 || n > 599) return fallback;
  return n;
}

function normalizeHeaders(headers) {
  if (!headers || typeof headers !== 'object') return Object.create(null);
  const out = Object.create(null);
  for (const [key, value] of Object.entries(headers)) {
    if (!key || value == null) continue;
    out[key] = value;
  }
  return out;
}

function defaultMessageFor(status) {
  switch (status) {
    case 400: return 'Bad Request';
    case 401: return 'Unauthorized';
    case 403: return 'Forbidden';
    case 404: return 'Not Found';
    case 405: return 'Method Not Allowed';
    case 408: return 'Request Timeout';
    case 409: return 'Conflict';
    case 413: return 'Payload Too Large';
    case 415: return 'Unsupported Media Type';
    case 419: return 'Page Expired';
    case 422: return 'Unprocessable Entity';
    case 429: return 'Too Many Requests';
    case 503: return 'Service Unavailable';
    default: return status >= 500 ? 'Internal Server Error' : 'HTTP Error';
  }
}



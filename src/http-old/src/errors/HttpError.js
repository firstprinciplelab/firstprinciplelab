'use strict';

function normalizeStatus(value, fallback = 500) {
  const status = Number(value);
  return Number.isInteger(status) && status >= 400 && status <= 599 ? status : fallback;
}

export class HttpError extends Error {
  constructor(status = 500, message = 'HTTP Error', options = {}) {
    const cause = options?.cause;
    super(String(message || 'HTTP Error'), cause === undefined ? undefined : { cause });
    this.name = options.name || new.target.name || 'HttpError';
    this.status = normalizeStatus(status);
    this.statusCode = this.status;
    this.code = options.code || `HTTP_${this.status}`;
    this.expose = options.expose ?? this.status < 500;
    this.headers = options.headers && typeof options.headers === 'object'
      ? { ...options.headers }
      : null;
    this.details = options.details ?? null;
    this.type = options.type || null;
    this.instance = options.instance || null;
    this.retryAfter = options.retryAfter ?? null;
    this.destroyAfterResponse = options.destroyAfterResponse === true;
  }

  toJSON({ includeDetails = this.expose } = {}) {
    const output = {
      name: this.name,
      code: this.code,
      status: this.status,
      message: this.expose ? this.message : 'Internal Server Error',
    };
    if (includeDetails && this.details != null) output.details = this.details;
    return output;
  }
}

export class BadRequestError extends HttpError {
  constructor(message = 'Bad Request', options = {}) {
    super(400, message, { code: 'HTTP_BAD_REQUEST', ...options });
  }
}

export class UnauthorizedError extends HttpError {
  constructor(message = 'Unauthorized', options = {}) {
    super(401, message, { code: 'HTTP_UNAUTHORIZED', ...options });
  }
}

export class ForbiddenError extends HttpError {
  constructor(message = 'Forbidden', options = {}) {
    super(403, message, { code: 'HTTP_FORBIDDEN', ...options });
  }
}

export class NotFoundError extends HttpError {
  constructor(message = 'Not Found', options = {}) {
    super(404, message, { code: 'HTTP_NOT_FOUND', ...options });
  }
}

export class MethodNotAllowedError extends HttpError {
  constructor(message = 'Method Not Allowed', options = {}) {
    super(405, message, { code: 'HTTP_METHOD_NOT_ALLOWED', ...options });
  }
}

export class NotAcceptableError extends HttpError {
  constructor(message = 'Not Acceptable', options = {}) {
    super(406, message, { code: 'HTTP_NOT_ACCEPTABLE', ...options });
  }
}

export class RequestTimeoutError extends HttpError {
  constructor(message = 'Request Timeout', options = {}) {
    super(408, message, { code: 'HTTP_REQUEST_TIMEOUT', ...options });
  }
}

export class ConflictError extends HttpError {
  constructor(message = 'Conflict', options = {}) {
    super(409, message, { code: 'HTTP_CONFLICT', ...options });
  }
}

export class PayloadTooLargeError extends HttpError {
  constructor(message = 'Payload Too Large', options = {}) {
    super(413, message, { code: 'HTTP_PAYLOAD_TOO_LARGE', ...options });
  }
}


export class UriTooLongError extends HttpError {
  constructor(message = 'URI Too Long', options = {}) {
    super(414, message, { code: 'HTTP_URI_TOO_LONG', ...options });
  }
}

export class RequestHeaderFieldsTooLargeError extends HttpError {
  constructor(message = 'Request Header Fields Too Large', options = {}) {
    super(431, message, { code: 'HTTP_REQUEST_HEADERS_TOO_LARGE', ...options });
  }
}

export class UnsupportedMediaTypeError extends HttpError {
  constructor(message = 'Unsupported Media Type', options = {}) {
    super(415, message, { code: 'HTTP_UNSUPPORTED_MEDIA_TYPE', ...options });
  }
}

export class RangeNotSatisfiableError extends HttpError {
  constructor(message = 'Range Not Satisfiable', options = {}) {
    super(416, message, { code: 'HTTP_RANGE_NOT_SATISFIABLE', ...options });
  }
}

export class UnprocessableEntityError extends HttpError {
  constructor(message = 'Unprocessable Entity', options = {}) {
    super(422, message, { code: 'HTTP_UNPROCESSABLE_ENTITY', ...options });
  }
}

export class TooManyRequestsError extends HttpError {
  constructor(message = 'Too Many Requests', options = {}) {
    super(429, message, { code: 'HTTP_TOO_MANY_REQUESTS', ...options });
  }
}

export class ClientAbortedError extends HttpError {
  constructor(message = 'Client Aborted Request', options = {}) {
    super(499, message, { code: 'HTTP_CLIENT_ABORTED', expose: false, ...options });
  }
}

export class ServiceUnavailableError extends HttpError {
  constructor(message = 'Service Unavailable', options = {}) {
    super(503, message, { code: 'HTTP_SERVICE_UNAVAILABLE', expose: false, ...options });
  }
}

export function asHttpError(error, fallbackStatus = 500) {
  if (error instanceof HttpError) return error;
  const status = normalizeStatus(error?.statusCode ?? error?.status, fallbackStatus);
  return new HttpError(status, error?.message || 'Internal Server Error', {
    code: error?.code,
    expose: error?.expose,
    headers: error?.headers,
    details: error?.details,
    cause: error,
  });
}

export class ConfigurationError extends HttpError {
  constructor(message = 'Invalid HTTP configuration', options = {}) {
    super(500, message, { code: 'HTTP_CONFIGURATION_ERROR', expose: true, ...options });
  }
}

export function isHttpError(error) {
  return error instanceof HttpError || !!(error && Number.isInteger(Number(error.status || error.statusCode)));
}

const STATUS_MESSAGES = Object.freeze({
  200: 'OK', 201: 'Created', 202: 'Accepted', 204: 'No Content',
  301: 'Moved Permanently', 302: 'Found', 304: 'Not Modified', 307: 'Temporary Redirect', 308: 'Permanent Redirect',
  400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed',
  406: 'Not Acceptable', 408: 'Request Timeout', 409: 'Conflict', 410: 'Gone', 412: 'Precondition Failed',
  413: 'Payload Too Large', 414: 'URI Too Long', 415: 'Unsupported Media Type', 416: 'Range Not Satisfiable',
  422: 'Unprocessable Entity', 423: 'Locked', 425: 'Too Early', 428: 'Precondition Required', 429: 'Too Many Requests',
  431: 'Request Header Fields Too Large', 499: 'Client Closed Request', 500: 'Internal Server Error', 501: 'Not Implemented',
  502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout',
});

export function statusMessage(status) {
  return STATUS_MESSAGES[Number(status)] || String(status);
}

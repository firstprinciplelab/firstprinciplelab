'use strict';

export class AxiosError extends Error {
  constructor(message, options = {}) {
    super(String(message || 'RawNode Axios error'), { cause: options.cause });
    this.name = options.name || new.target.name || 'AxiosError';
    this.code = options.code || 'AXIOS_ERROR';
    this.retryable = options.retryable === true;
    this.delivery = options.delivery || null;
    this.phase = options.phase || null;
    this.status = options.status ?? options.response?.status ?? null;
    this.requestId = options.requestId || options.request?.id || null;
    this.request = options.request || null;
    this.response = options.response || null;
    this.details = options.details && typeof options.details === 'object' ? { ...options.details } : null;
    this.expose = options.expose === true;
    if (Error.captureStackTrace) Error.captureStackTrace(this, new.target);
  }

  toJSON() {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      retryable: this.retryable,
      delivery: this.delivery,
      phase: this.phase,
      status: this.status,
      requestId: this.requestId,
      details: this.details,
    };
  }
}

export class HttpConfigurationError extends AxiosError {
  constructor(message, options = {}) { super(message, { ...options, name: 'HttpConfigurationError', code: options.code || 'HTTP_CONFIGURATION_ERROR' }); }
}
export class HttpNetworkError extends AxiosError {
  constructor(message, options = {}) { super(message, { ...options, name: 'HttpNetworkError', code: options.code || 'HTTP_NETWORK_ERROR', retryable: options.retryable !== false }); }
}
export class HttpTimeoutError extends AxiosError {
  constructor(message, options = {}) { super(message, { ...options, name: 'HttpTimeoutError', code: options.code || 'HTTP_TIMEOUT', retryable: options.retryable !== false }); }
}
export class HttpAbortError extends AxiosError {
  constructor(message = 'HTTP operation aborted.', options = {}) { super(message, { ...options, name: 'HttpAbortError', code: options.code || 'HTTP_ABORTED', retryable: false }); }
}
export class HttpStatusError extends AxiosError {
  constructor(response, options = {}) {
    super(options.message || `HTTP request failed with status ${response?.status ?? 'unknown'}.`, {
      ...options,
      name: 'HttpStatusError',
      code: options.code || 'HTTP_STATUS_ERROR',
      status: response?.status,
      response,
    });
  }
}
export class HttpParseError extends AxiosError {
  constructor(message, options = {}) { super(message, { ...options, name: 'HttpParseError', code: options.code || 'HTTP_PARSE_ERROR', retryable: false }); }
}
export class HttpBodyLimitError extends AxiosError {
  constructor(message, options = {}) { super(message, { ...options, name: 'HttpBodyLimitError', code: options.code || 'HTTP_BODY_LIMIT', retryable: false }); }
}
export class HttpRedirectError extends AxiosError {
  constructor(message, options = {}) { super(message, { ...options, name: 'HttpRedirectError', code: options.code || 'HTTP_REDIRECT_ERROR' }); }
}
export class HttpSecurityError extends AxiosError {
  constructor(message, options = {}) { super(message, { ...options, name: 'HttpSecurityError', code: options.code || 'HTTP_SECURITY_ERROR', retryable: false }); }
}
export class HttpCircuitOpenError extends AxiosError {
  constructor(origin, options = {}) { super(`Circuit is open for ${origin}.`, { ...options, name: 'HttpCircuitOpenError', code: 'HTTP_CIRCUIT_OPEN', retryable: true, details: { ...(options.details || {}), origin } }); }
}
export class HttpQueueFullError extends AxiosError {
  constructor(message = 'HTTP request queue is full.', options = {}) { super(message, { ...options, name: 'HttpQueueFullError', code: options.code || 'HTTP_QUEUE_FULL', retryable: true }); }
}
export class HttpClosedError extends AxiosError {
  constructor(message = 'HTTP client is closed.', options = {}) { super(message, { ...options, name: 'HttpClosedError', code: 'HTTP_CLIENT_CLOSED', retryable: false }); }
}
export class HttpRetryExhaustedError extends AxiosError {
  constructor(message, options = {}) { super(message, { ...options, name: 'HttpRetryExhaustedError', code: options.code || 'HTTP_RETRY_EXHAUSTED' }); }
}
export class HttpWorkerError extends AxiosError {
  constructor(message, options = {}) { super(message, { ...options, name: 'HttpWorkerError', code: options.code || 'HTTP_WORKER_ERROR' }); }
}

export function normalizeHttpError(error, options = {}) {
  if (error instanceof AxiosError) {
    if (options.request && !error.request) error.request = options.request;
    if (options.requestId && !error.requestId) error.requestId = options.requestId;
    if (options.delivery && !error.delivery) error.delivery = options.delivery;
    if (options.phase && !error.phase) error.phase = options.phase;
    return error;
  }
  const code = error?.code || options.code || 'HTTP_NETWORK_ERROR';
  if (code === 'ABORT_ERR' || error?.name === 'AbortError') return new HttpAbortError(error?.message, { ...options, cause: error, code: 'HTTP_ABORTED' });
  return new HttpNetworkError(error?.message || String(error), { ...options, cause: error, code });
}

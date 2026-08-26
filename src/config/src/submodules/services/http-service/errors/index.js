'use strict';

class TimeoutError extends Error {
  constructor(phase, message) {
    super(message || ('Timeout at phase: ' + String(phase)));
    this.name = 'TimeoutError';
    this.code = 'ETIMEOUT';
    this.phase = phase;
  }
}

class PolicyViolationError extends Error {
  constructor(message) {
    super(message || 'Request policy violated');
    this.name = 'PolicyViolationError';
    this.code = 'EPOLICY';
  }
}

class OversizeError extends Error {
  constructor(limit, actual) {
    super('Response body exceeded limit: ' + String(limit) + ' bytes (got ' + String(actual) + ')');
    this.name = 'OversizeError';
    this.code = 'EOVERSIZE';
    this.limit = limit;
    this.actual = actual;
  }
}

class RetryExhaustedError extends Error {
  constructor(attempts, lastError) {
    super('Retry attempts exhausted: ' + String(attempts));
    this.name = 'RetryExhaustedError';
    this.code = 'ERETRY';
    this.attempts = attempts;
    this.lastError = lastError;
  }
}

class CircuitOpenError extends Error {
  constructor(host) {
    super('Circuit open for host: ' + String(host));
    this.name = 'CircuitOpenError';
    this.code = 'ECIRCUITOPEN';
    this.host = host;
  }
}

class RateLimitedError extends Error {
  constructor(host, waitMs) {
    super('Rate limited for host: ' + String(host) + ' (wait ' + String(waitMs) + ' ms)');
    this.name = 'RateLimitedError';
    this.code = 'ERATELIMITED';
    this.host = host;
    this.waitMs = waitMs;
  }
}

export default {
  TimeoutError,
  PolicyViolationError,
  OversizeError,
  RetryExhaustedError,
  CircuitOpenError,
  RateLimitedError
};
export  {
  TimeoutError,
  PolicyViolationError,
  OversizeError,
  RetryExhaustedError,
  CircuitOpenError,
  RateLimitedError
};




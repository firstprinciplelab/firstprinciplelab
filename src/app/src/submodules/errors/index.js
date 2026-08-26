'use strict';

const CAPTURE_STACKS = process.env.RAWNODE_HTTP_CAPTURE_STACKS === '1';

class BaseError extends Error {
  constructor(message) {
    super(message);
    this.name = this.constructor.name;
    if (CAPTURE_STACKS && typeof Error.captureStackTrace === 'function') {
      Error.captureStackTrace(this, this.constructor);
    } else {
      // Keep stack minimal/omitted in hot path by default
      Object.defineProperty(this, 'stack', {
        value: undefined,
        writable: true,
        configurable: true
      });
    }
  }
}

class HTTPError extends BaseError {
  constructor(status = 500, code = 'HTTP_ERROR', message = 'HTTP Error', details) {
    super(message);
    this.status = status;
    this.code = code;
    if (details !== undefined) this.details = details;
    this.expose = status >= 400 && status < 500; // safe to show message for 4xx
  }
  toJSON() {
    const out = {
      name: this.name,
      status: this.status,
      code: this.code,
      message: this.message
    };
    if (this.details !== undefined) out.details = this.details;
    return out;
  }
}

class BodyTooLargeError extends HTTPError {
  constructor(message = 'Payload Too Large', details) {
    super(413, 'ERR_BODY_TOO_LARGE', message, details);
  }
}

class UnsupportedMediaTypeError extends HTTPError {
  constructor(message = 'Unsupported Media Type', details) {
    super(415, 'ERR_UNSUPPORTED_MEDIA_TYPE', message, details);
  }
}

class MalformedBodyError extends HTTPError {
  constructor(message = 'Malformed Request Body', details) {
    super(400, 'ERR_MALFORMED_BODY', message, details);
  }
}

class BodyConsumedError extends HTTPError {
  constructor(message = 'Request body already consumed', details) {
    super(400, 'ERR_BODY_CONSUMED', message, details);
  }
}

class AuthHeaderError extends HTTPError {
  constructor(message = 'Invalid Authorization header', details) {
    super(400, 'ERR_AUTH_HEADER', message, details);
  }
}

class CookieSignatureError extends HTTPError {
  constructor(message = 'Invalid cookie signature', details) {
    super(400, 'ERR_COOKIE_SIGNATURE', message, details);
  }
}

export default {
  HTTPError,
  BodyTooLargeError,
  UnsupportedMediaTypeError,
  MalformedBodyError,
  BodyConsumedError,
  AuthHeaderError,
  CookieSignatureError
};

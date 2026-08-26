"use strict";


const CAPTURE_STACKS = process.env.RAWNODE_HTTP_CAPTURE_STACKS === '1';

class HTTPError extends Error {
  constructor(status=500, message="Internal Server Error", props={}) {
    super(message); this.name="HTTPError"; this.status=status; this.expose= status>=400 && status<500; Object.assign(this, props);
    if (Error.captureStackTrace) Error.captureStackTrace(this, HTTPError);
  }
}
class ValidationError extends Error {
  constructor(message="Bad Request", props={}) { super(message); this.name="ValidationError"; Object.assign(this, props); if (Error.captureStackTrace) Error.captureStackTrace(this, ValidationError); }
}
class TimeoutError extends Error {
  constructor(message="Timeout", props={}) { super(message); this.name="TimeoutError"; Object.assign(this, props); if (Error.captureStackTrace) Error.captureStackTrace(this, TimeoutError); }
}


class RHTTPError extends Error {
  constructor(status, code, message, details) {
    super(message || code || String(status));
    this.name = this.constructor.name;
    this.status = status | 0;
    this.code = code || null;
    this.details = details || null;
    if (Error.captureStackTrace) Error.captureStackTrace(this, this.constructor);
  }
  toJSON() {
    return { name: this.name, status: this.status, code: this.code, message: this.message, details: this.details };
  }
}

class MethodNotAllowedError extends HTTPError {
  constructor(message = "Method Not Allowed", details) {
    super(405, "METHOD_NOT_ALLOWED", message, details);
  }
}

class NotFoundError extends HTTPError {
  constructor(message = "Not Found", details) {
    super(404, "NOT_FOUND", message, details);
  }
}

class InvalidPathError extends HTTPError {
  constructor(message = "Invalid Path", details) {
    super(400, "INVALID_PATH", message, details);
  }
}

class DecodeError extends HTTPError {
  constructor(message = "Bad Request (decode error)", details) {
    super(400, "DECODE_ERROR", message, details);
  }
}


// added 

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

export default { HTTPError, ValidationError, TimeoutError,MethodNotAllowedError, NotFoundError, InvalidPathError, DecodeError, RHTTPError,
  BodyTooLargeError, UnsupportedMediaTypeError, MalformedBodyError, BodyConsumedError, AuthHeaderError, CookieSignatureError, BaseError
 };
export  { HTTPError, ValidationError, TimeoutError,MethodNotAllowedError, NotFoundError, InvalidPathError, DecodeError, RHTTPError,
  BodyTooLargeError, UnsupportedMediaTypeError, MalformedBodyError, BodyConsumedError, AuthHeaderError, CookieSignatureError, BaseError
 };

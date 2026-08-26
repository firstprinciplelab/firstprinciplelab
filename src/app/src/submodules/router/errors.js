"use strict";

// src/submodules/router/errors.js

class HTTPError extends Error {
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

export default { HTTPError, MethodNotAllowedError, NotFoundError, InvalidPathError, DecodeError };
export  { HTTPError, MethodNotAllowedError, NotFoundError, InvalidPathError, DecodeError };

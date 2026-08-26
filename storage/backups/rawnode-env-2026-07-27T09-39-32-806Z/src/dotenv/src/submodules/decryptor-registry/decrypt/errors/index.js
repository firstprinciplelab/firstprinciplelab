

"use strict";
class BaseError extends Error {
  constructor(code, message, ctx) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    if (ctx && typeof ctx === "object") { for (const k of Object.keys(ctx)) this[k] = ctx[k]; }
    if (typeof Error.captureStackTrace === "function") { Error.captureStackTrace(this, this.constructor); }
  }
}
class ParseError extends BaseError {}
class PolicyViolationError extends BaseError {}
class KeyNotFoundError extends BaseError {}
class DecryptError extends BaseError {}
class TimeoutError extends BaseError {}


export default { BaseError, ParseError, PolicyViolationError, KeyNotFoundError, DecryptError, TimeoutError };

export  { BaseError, ParseError, PolicyViolationError, KeyNotFoundError, DecryptError, TimeoutError };

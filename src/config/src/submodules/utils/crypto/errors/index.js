'use strict';

const CODES = {
  WeakParamError: 'ERR_WEAK_PARAM',
  BadTagError: 'ERR_BAD_TAG',
  TimeoutError: 'ERR_TIMEOUT',
  PolicyViolationError: 'ERR_POLICY_VIOLATION'
};

function makeError(name, message, props) {
  const err = new Error(message);
  err.name = name;
  err.code = CODES[name] || name;
  if (props && typeof props === 'object') {
    for (const k of Object.keys(props)) {
      err[k] = props[k];
    }
  }
  Error.captureStackTrace(err, makeError);
  return err;
}

class WeakParamError extends Error {
  constructor(message, props) {
    super(message);
    this.name = 'WeakParamError';
    this.code = CODES.WeakParamError;
    if (props && typeof props === 'object') {
      for (const k of Object.keys(props)) { this[k] = props[k]; }
    }
    Error.captureStackTrace(this, WeakParamError);
  }
}

class BadTagError extends Error {
  constructor(message, props) {
    super(message);
    this.name = 'BadTagError';
    this.code = CODES.BadTagError;
    if (props && typeof props === 'object') {
      for (const k of Object.keys(props)) { this[k] = props[k]; }
    }
    Error.captureStackTrace(this, BadTagError);
  }
}

class TimeoutError extends Error {
  constructor(message, props) {
    super(message);
    this.name = 'TimeoutError';
    this.code = CODES.TimeoutError;
    if (props && typeof props === 'object') {
      for (const k of Object.keys(props)) { this[k] = props[k]; }
    }
    Error.captureStackTrace(this, TimeoutError);
  }
}

class PolicyViolationError extends Error {
  constructor(message, props) {
    super(message);
    this.name = 'PolicyViolationError';
    this.code = CODES.PolicyViolationError;
    if (props && typeof props === 'object') {
      for (const k of Object.keys(props)) { this[k] = props[k]; }
    }
    Error.captureStackTrace(this, PolicyViolationError);
  }
}

export default {
  CODES,
  makeError,
  WeakParamError,
  BadTagError,
  TimeoutError,
  PolicyViolationError
};



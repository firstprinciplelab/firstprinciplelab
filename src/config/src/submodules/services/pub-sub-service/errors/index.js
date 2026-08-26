'use strict';


// src/submodules/services/pub-sub-service/errors.js

class OverflowError extends Error {
  constructor(message, ctx) {
    super(message || 'Mailbox overflow');
    this.name = 'OverflowError';
    this.code = 'ERR_PUBSUB_OVERFLOW';
    this.ctx = ctx || null;
    if (typeof Error.captureStackTrace === 'function') {
      Error.captureStackTrace(this, OverflowError);
    }
  }
}

class TimeoutError extends Error {
  constructor(message, ctx) {
    super(message || 'Request timed out');
    this.name = 'TimeoutError';
    this.code = 'ERR_PUBSUB_TIMEOUT';
    this.ctx = ctx || null;
    if (typeof Error.captureStackTrace === 'function') {
      Error.captureStackTrace(this, TimeoutError);
    }
  }
}

class PolicyViolationError extends Error {
  constructor(message, ctx) {
    super(message || 'Policy violation');
    this.name = 'PolicyViolationError';
    this.code = 'ERR_PUBSUB_POLICY';
    this.ctx = ctx || null;
    if (typeof Error.captureStackTrace === 'function') {
      Error.captureStackTrace(this, PolicyViolationError);
    }
  }
}

class AbortedError extends Error {
  constructor(message, ctx) {
    super(message || 'Operation aborted');
    this.name = 'AbortedError';
    this.code = 'ERR_PUBSUB_ABORTED';
    this.ctx = ctx || null;
    if (typeof Error.captureStackTrace === 'function') {
      Error.captureStackTrace(this, AbortedError);
    }
  }
}

export default {
  OverflowError,
  TimeoutError,
  PolicyViolationError,
  AbortedError
};


export  {
  OverflowError,
  TimeoutError,
  PolicyViolationError,
  AbortedError
};




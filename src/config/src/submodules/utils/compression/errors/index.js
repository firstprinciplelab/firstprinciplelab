'use strict';

/**
 * Typed errors for CompressionUtils.
 */

class OversizeError extends Error {
  constructor(message, options) {
    super(message);
    this.name = 'OversizeError';
    this.code = 'ERR_COMP_OVERSIZE';
    if (options && options.limit !== undefined) this.limit = options.limit;
    if (options && options.size !== undefined) this.size = options.size;
    if (options && options.direction !== undefined) this.direction = options.direction; // 'input' | 'output'
  }
}

class CodecError extends Error {
  constructor(message, options) {
    super(message);
    this.name = 'CodecError';
    this.code = 'ERR_COMP_CODEC';
    if (options && options.algo) this.algo = options.algo;
  }
}

class DictionaryNotFoundError extends Error {
  constructor(name, version) {
    super('Dictionary not found: ' + String(name) + '@' + String(version));
    this.name = 'DictionaryNotFoundError';
    this.code = 'ERR_COMP_DICT_NOT_FOUND';
    this.dict = { name: name, version: version };
  }
}

class TimeoutError extends Error {
  constructor(deadlineMs) {
    super('Compression operation timed out at ' + String(deadlineMs) + 'ms');
    this.name = 'TimeoutError';
    this.code = 'ERR_COMP_TIMEOUT';
    this.deadlineMs = deadlineMs;
  }
}

export default {
  OversizeError,
  CodecError,
  DictionaryNotFoundError,
  TimeoutError
};



'use strict';


// src/submodules/config/errors/index.js

class MissingKeyError extends Error {
  constructor(path) {
    super('Missing config key: ' + path);
    this.name = 'MissingKeyError';
    this.code = 'ERR_CONFIG_MISSING_KEY';
    this.path = path;
  }
}

class ValidationError extends Error {
  constructor(errors) {
    super('Configuration validation failed');
    this.name = 'ValidationError';
    this.code = 'ERR_CONFIG_VALIDATION';
    this.errors = Array.isArray(errors) ? errors : [];
  }
}

class SchemaError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SchemaError';
    this.code = 'ERR_CONFIG_SCHEMA';
  }
}

class RemoteError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RemoteError';
    this.code = 'ERR_CONFIG_REMOTE';
  }
}

export default {
  MissingKeyError,
  ValidationError,
  SchemaError,
  RemoteError
};
export  {
  MissingKeyError,
  ValidationError,
  SchemaError,
  RemoteError
};




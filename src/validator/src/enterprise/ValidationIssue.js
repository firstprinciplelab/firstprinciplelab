'use strict';

const { normalizePath, pathToString, cloneSafe } = require('./support');

class ValidationIssue {
  constructor(options = {}) {
    this.code = options.code || 'INVALID_VALUE';
    this.rule = options.rule || null;
    this.message = options.message || 'The value is invalid.';
    this.path = normalizePath(options.path || options.field || []);
    this.field = pathToString(this.path);
    this.severity = options.severity || 'error';
    this.status = Number.isInteger(options.status) ? options.status : 422;
    this.expected = options.expected;
    this.receivedType = options.receivedType;
    this.parameters = options.parameters == null ? null : cloneSafe(options.parameters);
    this.meta = options.meta == null ? null : cloneSafe(options.meta);
  }

  toJSON() {
    const out = {
      code: this.code,
      rule: this.rule,
      message: this.message,
      path: this.path.slice(),
      field: this.field,
      severity: this.severity,
      status: this.status,
    };
    if (this.expected !== undefined) out.expected = this.expected;
    if (this.receivedType !== undefined) out.receivedType = this.receivedType;
    if (this.parameters !== null) out.parameters = cloneSafe(this.parameters);
    if (this.meta !== null) out.meta = cloneSafe(this.meta);
    return out;
  }
}

module.exports = { ValidationIssue };



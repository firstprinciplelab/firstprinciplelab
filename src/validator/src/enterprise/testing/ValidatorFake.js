'use strict';

const { ValidatorManager } = require('../ValidatorManager');
const { ValidationResult } = require('../ValidationResult');
const { ErrorBag } = require('../ErrorBag');

class FakeDatabaseAdapter {
  constructor(records = {}) { this.records = new Map(Object.entries(records)); this.queries = []; }
  _rows(collection) { return this.records.get(collection) || []; }
  async unique(query) { this.queries.push({ type: 'unique', ...query }); return !(await this.exists(query)); }
  async exists(query) {
    this.queries.push({ type: 'exists', ...query });
    return this._rows(query.collection).some((row) => row?.[query.column] === query.value && !(query.options?.ignore != null && row?.[query.options.ignoreColumn || '_id'] === query.options.ignore));
  }
  reset() { this.queries.length = 0; }
}

class ValidatorFake {
  constructor(options = {}) {
    this.manager = options.manager || new ValidatorManager({ profile: 'enterprise', observability: { enabled: false }, adapters: options.adapters });
    this._results = [];
    this._forced = null;
  }
  pass(data = {}) { this._forced = new ValidationResult({ isValid: true, errorBag: new ErrorBag(), data, validatedData: data, profile: 'enterprise' }); return this; }
  fail(issues = []) { this._forced = new ValidationResult({ isValid: false, issues, data: {}, validatedData: {}, profile: 'enterprise' }); return this; }
  async validate(schema, data, context = {}, options = {}) {
    const result = this._forced || await this.manager.validateAsync(schema, data, context, options);
    this._results.push({ schema, data, context, result });
    return result;
  }
  assertValidated(predicate = undefined) {
    if (!this._results.length) throw new Error('Expected validation to occur, but it did not.');
    if (predicate && !this._results.some(predicate)) throw new Error('No validation invocation matched the predicate.');
  }
  assertNotValidated() { if (this._results.length) throw new Error(`Expected no validation, received ${this._results.length} invocation(s).`); }
  invocations() { return this._results.slice(); }
  reset() { this._results.length = 0; this._forced = null; return this; }
  close() { return this.manager.close(); }
}

module.exports = { ValidatorFake, FakeDatabaseAdapter };



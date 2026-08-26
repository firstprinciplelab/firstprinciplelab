'use strict';

const { ErrorBag } = require('./ErrorBag');
const { cloneSafe, getPath, setPath, deletePath } = require('./support');
const { ValidationIssue } = require('./ValidationIssue');

class SafeValidatedInput {
  constructor(data) { this._data = data || Object.create(null); }
  all() { return cloneSafe(this._data); }
  only(fields = []) {
    const out = Object.create(null);
    for (const field of Array.isArray(fields) ? fields : [fields]) {
      const value = getPath(this._data, field, undefined);
      if (value !== undefined) setPath(out, field, cloneSafe(value));
    }
    return out;
  }
  except(fields = []) {
    const out = cloneSafe(this._data);
    for (const field of Array.isArray(fields) ? fields : [fields]) deletePath(out, field);
    return out;
  }
  merge(values = {}) { return { ...cloneSafe(this._data), ...cloneSafe(values) }; }
}

class ValidationResult {
  constructor(options = {}) {
    this.errorBag = options.errorBag instanceof ErrorBag ? options.errorBag : new ErrorBag(options.issues || []);
    this.isValid = options.isValid ?? !this.errorBag.has();
    this.errors = options.errors || this.errorBag.toLegacy();
    this.data = options.data ?? null;
    this.validatedData = options.validatedData ?? options.data ?? null;
    this.sanitizedData = options.sanitizedData;
    this.issues = this.errorBag.toJSON();
    this.warnings = options.warnings || [];
    this.meta = options.meta || Object.create(null);
    this.timings = options.timings || Object.create(null);
    this.profile = options.profile || 'strict';
    this.schemaId = options.schemaId || null;
    if (options.benchmark) this.benchmark = options.benchmark;
  }

  refresh() {
    this.isValid = !this.errorBag.has();
    this.errors = this.errorBag.toLegacy();
    this.issues = this.errorBag.toJSON();
    return this;
  }
  addIssue(issue) { this.errorBag.add(issue instanceof ValidationIssue ? issue : new ValidationIssue(issue)); return this.refresh(); }
  addWarning(warning) { this.warnings.push(cloneSafe(warning)); return this; }
  passes() { return this.isValid; }
  fails() { return !this.isValid; }
  validated() { return cloneSafe(this.validatedData || Object.create(null)); }
  safe() { return new SafeValidatedInput(this.validatedData || Object.create(null)); }
  first(field, fallback) { return this.errorBag.first(field, fallback); }
  throwIfInvalid(ErrorClass = null) {
    if (this.isValid) return this;
    const error = ErrorClass
      ? new ErrorClass(this)
      : Object.assign(new Error('Validation failed.'), { name: 'ValidationException', code: 'VALIDATION_FAILED', status: 422, result: this });
    throw error;
  }
  toProblemDetails(options = {}) { return this.errorBag.toProblemDetails(options); }
  toJSON() {
    const out = {
      isValid: this.isValid,
      errors: this.errors,
      data: cloneSafe(this.data),
      validatedData: cloneSafe(this.validatedData),
      issues: this.issues,
      warnings: cloneSafe(this.warnings),
      meta: cloneSafe(this.meta),
      timings: cloneSafe(this.timings),
      profile: this.profile,
      schemaId: this.schemaId,
    };
    if (this.sanitizedData !== undefined) out.sanitizedData = cloneSafe(this.sanitizedData);
    if (this.benchmark !== undefined) out.benchmark = cloneSafe(this.benchmark);
    return out;
  }
}

module.exports = { ValidationResult, SafeValidatedInput };



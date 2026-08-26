'use strict';

const { ValidationIssue } = require('./ValidationIssue');
const { normalizePath, pathToString } = require('./support');

class ErrorBag {
  constructor(issues = []) {
    this._issues = [];
    this._byField = new Map();
    for (const issue of issues || []) this.add(issue);
  }

  get size() { return this._issues.length; }
  get length() { return this._issues.length; }

  add(issue) {
    const normalized = issue instanceof ValidationIssue ? issue : new ValidationIssue(issue);
    const field = normalized.field;
    this._issues.push(normalized);
    const list = this._byField.get(field) || [];
    list.push(normalized);
    this._byField.set(field, list);
    return normalized;
  }

  merge(other, prefix = []) {
    const bag = other instanceof ErrorBag ? other : new ErrorBag(other?.issues || other || []);
    const base = normalizePath(prefix);
    for (const issue of bag.all()) {
      this.add(new ValidationIssue({ ...issue.toJSON(), path: [...base, ...issue.path] }));
    }
    return this;
  }

  has(field = undefined) {
    if (field === undefined) return this._issues.length > 0;
    return this._byField.has(pathToString(field));
  }

  first(field = undefined, fallback = undefined) {
    if (field === undefined) return this._issues[0]?.message ?? fallback;
    return this._byField.get(pathToString(field))?.[0]?.message ?? fallback;
  }

  firstIssue(field = undefined) {
    if (field === undefined) return this._issues[0] || null;
    return this._byField.get(pathToString(field))?.[0] || null;
  }

  all(field = undefined) {
    if (field === undefined) return this._issues.slice();
    return (this._byField.get(pathToString(field)) || []).slice();
  }

  messages(field = undefined) {
    if (field !== undefined) return this.all(field).map((issue) => issue.message);
    const out = Object.create(null);
    for (const [key, issues] of this._byField) out[key] = issues.map((issue) => issue.message);
    return out;
  }

  fields() { return Array.from(this._byField.keys()); }
  count(field = undefined) { return this.all(field).length; }

  only(fields = []) {
    const allowed = new Set((Array.isArray(fields) ? fields : [fields]).map(pathToString));
    return new ErrorBag(this._issues.filter((issue) => allowed.has(issue.field)));
  }

  except(fields = []) {
    const blocked = new Set((Array.isArray(fields) ? fields : [fields]).map(pathToString));
    return new ErrorBag(this._issues.filter((issue) => !blocked.has(issue.field)));
  }

  toLegacy() {
    const out = Object.create(null);
    for (const [field, issues] of this._byField) {
      out[field] = issues.map((issue) => ({
        message: issue.message,
        code: issue.code,
        severity: issue.severity,
        status: issue.status,
      }));
    }
    return out;
  }

  toProblemDetails(options = {}) {
    const status = options.status || Math.max(422, ...this._issues.map((issue) => issue.status || 422));
    return {
      type: options.type || 'https://rawnode.org/problems/validation',
      title: options.title || 'Validation failed',
      status,
      detail: options.detail || `${this._issues.length} validation issue${this._issues.length === 1 ? '' : 's'} occurred.`,
      errors: this.toJSON(),
      ...(options.instance ? { instance: options.instance } : {}),
    };
  }

  toJsonApiErrors() {
    return this._issues.map((issue) => ({
      status: String(issue.status || 422),
      code: issue.code,
      title: issue.message,
      source: { pointer: `/${issue.path.map((part) => String(part).replace(/~/g, '~0').replace(/\//g, '~1')).join('/')}` },
      meta: { rule: issue.rule, severity: issue.severity },
    }));
  }

  toJSON() { return this._issues.map((issue) => issue.toJSON()); }
  [Symbol.iterator]() { return this._issues[Symbol.iterator](); }
}

module.exports = { ErrorBag };



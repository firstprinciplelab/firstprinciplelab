'use strict';

import { cloneSafe, deepFreeze, normalizePath, pathToString } from './support.mjs';
import { RESULT_AUTHORITY } from './contracts.mjs';

export class UniversalValidationIssue {
  constructor(values = {}) {
    this.path = Object.freeze(normalizePath(values.path || values.field || []));
    this.field = values.field || pathToString(this.path);
    this.rule = values.rule || null;
    this.ruleVersion = values.ruleVersion || null;
    this.code = values.code || 'INVALID_VALUE';
    this.message = values.message || 'The value is invalid.';
    this.severity = values.severity || 'error';
    this.status = Number.isInteger(values.status) ? values.status : 422;
    this.origin = values.origin || 'universal';
    this.retryable = values.retryable === true;
    this.pending = values.pending === true;
    this.meta = values.meta == null ? null : deepFreeze(cloneSafe(values.meta, { cycles: 'allow', blocked: 'strip', getters: 'skip' }));
    Object.freeze(this);
  }
  toJSON() { return { path: [...this.path], field: this.field, rule: this.rule, ruleVersion: this.ruleVersion, code: this.code, message: this.message, severity: this.severity, status: this.status, origin: this.origin, retryable: this.retryable, pending: this.pending, meta: this.meta == null ? null : cloneSafe(this.meta, { cycles: 'allow' }) }; }
}

export class UniversalErrorBag {
  constructor(issues = []) { this.issues = []; for (const issue of issues) this.add(issue); }
  add(issue) { this.issues.push(issue instanceof UniversalValidationIssue ? issue : new UniversalValidationIssue(issue)); return this; }
  has(field = null) { return field == null ? this.issues.some((issue) => issue.severity === 'error') : this.issues.some((issue) => issue.field === String(field) && issue.severity === 'error'); }
  first(field = null) { return field == null ? this.issues[0] || null : this.issues.find((issue) => issue.field === String(field)) || null; }
  get(field) { return this.issues.filter((issue) => issue.field === String(field)); }
  all() { return [...this.issues]; }
  count(severity = null) { return severity ? this.issues.filter((issue) => issue.severity === severity).length : this.issues.length; }
  toObject(options = {}) { const output = Object.create(null); for (const issue of this.issues) { const list = output[issue.field] || (output[issue.field] = []); list.push(options.messagesOnly === false ? issue.toJSON() : issue.message); } return output; }
  toJSON() { return this.issues.map((issue) => issue.toJSON()); }
  get size() { return this.issues.length; }
}

export class UniversalValidationResult {
  constructor(values = {}) {
    this.resultVersion = 1;
    this.schemaId = values.schemaId || null;
    this.schemaVersion = String(values.schemaVersion || '1');
    this.schemaBuildId = values.schemaBuildId || null;
    this.revision = values.revision ?? null;
    this.operationId = values.operationId || null;
    this.profile = values.profile || 'universal';
    this.target = values.target || 'universal';
    this.mode = values.mode || 'local';
    this.authority = values.authority || RESULT_AUTHORITY.PROVISIONAL;
    this.pending = Object.freeze([...(values.pending || [])]);
    this.stale = values.stale === true;
    this.errorBag = values.errorBag instanceof UniversalErrorBag ? values.errorBag : new UniversalErrorBag(values.issues || []);
    this.issues = Object.freeze(this.errorBag.all());
    this.warnings = Object.freeze(this.issues.filter((issue) => issue.severity === 'warning'));
    this.errors = deepFreeze(this.errorBag.toObject());
    this.input = values.input;
    this.validatedData = values.validatedData || Object.create(null);
    this.sanitizedData = values.sanitizedData;
    this.fieldStates = deepFreeze(values.fieldStates || Object.create(null));
    this.timings = deepFreeze(values.timings || Object.create(null));
    this.inputStats = deepFreeze(values.inputStats || Object.create(null));
    this.metadata = deepFreeze(values.metadata || Object.create(null));
    this.isValid = !this.errorBag.has() && this.pending.length === 0;
    this.valid = this.isValid;
    Object.freeze(this);
  }
  fails() { return !this.isValid; }
  passes() { return this.isValid; }
  validated() { return cloneSafe(this.validatedData, { cycles: 'allow', blocked: 'strip', getters: 'skip' }); }
  safe() { return { all: () => this.validated(), only: (...paths) => pick(this.validatedData, paths.flat()), except: (...paths) => omit(this.validatedData, paths.flat()) }; }
  toProblemDetails(options = {}) { return { type: options.type || 'https://rawnode.org/problems/validation', title: options.title || 'Validation failed.', status: options.status || 422, detail: options.detail || 'One or more fields failed validation.', instance: options.instance, schemaId: this.schemaId, buildId: this.schemaBuildId, errors: this.errors, issues: this.issues.map((issue) => issue.toJSON()), pending: [...this.pending] }; }
  toJSON() { return { resultVersion: this.resultVersion, schemaId: this.schemaId, schemaVersion: this.schemaVersion, schemaBuildId: this.schemaBuildId, revision: this.revision, operationId: this.operationId, profile: this.profile, target: this.target, mode: this.mode, authority: this.authority, valid: this.isValid, stale: this.stale, errors: cloneSafe(this.errors, { cycles: 'allow' }), issues: this.issues.map((issue) => issue.toJSON()), warnings: this.warnings.map((issue) => issue.toJSON()), pending: [...this.pending], validatedData: this.validated(), sanitizedData: this.sanitizedData === undefined ? undefined : cloneSafe(this.sanitizedData, { cycles: 'allow' }), fieldStates: cloneSafe(this.fieldStates, { cycles: 'allow' }), timings: cloneSafe(this.timings, { cycles: 'allow' }), inputStats: cloneSafe(this.inputStats, { cycles: 'allow' }), metadata: cloneSafe(this.metadata, { cycles: 'allow' }) }; }
}

function pick(source, paths) { const output = Object.create(null); for (const path of paths) { const parts = normalizePath(path); let current = source; for (const part of parts) { if (current == null) { current = undefined; break; } current = current[part]; } if (current !== undefined) assign(output, parts, current); } return output; }
function omit(source, paths) { const output = cloneSafe(source, { cycles: 'allow' }); for (const path of paths) { const parts = normalizePath(path); let current = output; for (let index = 0; index < parts.length - 1; index++) current = current?.[parts[index]]; if (current && parts.length) delete current[parts.at(-1)]; } return output; }
function assign(object, parts, value) { let current = object; for (let index = 0; index < parts.length - 1; index++) current = current[parts[index]] ||= typeof parts[index + 1] === 'number' ? [] : Object.create(null); if (parts.length) current[parts.at(-1)] = cloneSafe(value, { cycles: 'allow' }); }

export default UniversalValidationResult;

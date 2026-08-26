'use strict';

export class StorageLintReport {
  constructor(options = {}) {
    this.subject = options.subject || null;
    this.errors = [];
    this.warnings = [];
    this.info = [];
    this.metrics = {};
  }

  error(code, message, details = null) { this.errors.push(Object.freeze({ level: 'error', code, message, details })); return this; }
  warn(code, message, details = null) { this.warnings.push(Object.freeze({ level: 'warning', code, message, details })); return this; }
  note(code, message, details = null) { this.info.push(Object.freeze({ level: 'info', code, message, details })); return this; }
  metric(name, value) { this.metrics[name] = value; return this; }
  merge(input) {
    if (!input) return this;
    const value = typeof input.toJSON === 'function' ? input.toJSON() : input;
    for (const item of value.errors || []) this.errors.push(Object.freeze({ ...item }));
    for (const item of value.warnings || []) this.warnings.push(Object.freeze({ ...item }));
    for (const item of value.info || []) this.info.push(Object.freeze({ ...item }));
    Object.assign(this.metrics, value.metrics || {});
    return this;
  }
  get ok() { return this.errors.length === 0; }
  toJSON() { return { ok: this.ok, subject: this.subject, summary: { errors: this.errors.length, warnings: this.warnings.length, info: this.info.length }, errors: this.errors, warnings: this.warnings, info: this.info, metrics: Object.freeze({ ...this.metrics }) }; }
}

export default StorageLintReport;

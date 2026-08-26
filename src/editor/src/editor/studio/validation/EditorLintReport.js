'use strict';

export class EditorLintReport {
  constructor(input = {}) {
    this.definition = input.definition || null;
    this.errors = [];
    this.warnings = [];
    this.info = [];
    this.metrics = { ...(input.metrics || {}) };
  }
  error(code, message, details = null) { this.errors.push(Object.freeze({ code, message, details })); return this; }
  warning(code, message, details = null) { this.warnings.push(Object.freeze({ code, message, details })); return this; }
  note(code, message, details = null) { this.info.push(Object.freeze({ code, message, details })); return this; }
  merge(value) { for (const item of value?.errors || []) this.errors.push(item); for (const item of value?.warnings || []) this.warnings.push(item); for (const item of value?.info || []) this.info.push(item); Object.assign(this.metrics, value?.metrics || {}); return this; }
  get ok() { return this.errors.length === 0; }
  toJSON() { return { ok: this.ok, definition: this.definition, errors: this.errors, warnings: this.warnings, info: this.info, metrics: this.metrics, summary: { errors: this.errors.length, warnings: this.warnings.length, info: this.info.length } }; }
}
export default EditorLintReport;

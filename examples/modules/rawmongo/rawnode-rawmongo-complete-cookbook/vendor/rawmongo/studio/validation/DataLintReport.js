'use strict';
export class DataLintReport {
  constructor(subject = 'data-studio') { this.subject = subject; this.issues = []; }
  add(level, code, message, details = null) { this.issues.push(Object.freeze({ level, code, message, details })); return this; }
  merge(result) { for (const issue of result?.issues || []) this.issues.push(Object.freeze({ ...issue })); return this; }
  get errors() { return this.issues.filter((entry) => entry.level === 'error'); }
  get warnings() { return this.issues.filter((entry) => entry.level === 'warning'); }
  toJSON() { return Object.freeze({ ok: this.errors.length === 0, subject: this.subject, errors: this.errors.length, warnings: this.warnings.length, issues: Object.freeze([...this.issues]) }); }
}
export default DataLintReport;

'use strict';
import { deepFreeze } from '../support/index.js';
export class SdspaLintReport {
  constructor() { this.issues = []; }
  add(level, code, message, details = {}) { this.issues.push(deepFreeze({ level, code, message, ...details })); return this; }
  error(code, message, details = {}) { return this.add('error', code, message, details); }
  warning(code, message, details = {}) { return this.add('warning', code, message, details); }
  info(code, message, details = {}) { return this.add('info', code, message, details); }
  merge(value) { for (const issue of value?.issues || value || []) this.issues.push(deepFreeze({ ...issue })); return this; }
  get errors() { return this.issues.filter((item) => item.level === 'error'); }
  get warnings() { return this.issues.filter((item) => item.level === 'warning'); }
  toJSON() { return deepFreeze({ ok: this.errors.length === 0, errors: this.errors.length, warnings: this.warnings.length, issues: [...this.issues] }); }
}
export default SdspaLintReport;

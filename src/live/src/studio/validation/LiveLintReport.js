'use strict';
import { freeze } from '../support/index.js';
export class LiveLintReport {
  constructor({ target = null } = {}) { this.target = target; this.errors = []; this.warnings = []; this.info = []; }
  error(code, message, details = null) { this.errors.push({ level: 'error', code, message, details }); return this; }
  warn(code, message, details = null) { this.warnings.push({ level: 'warning', code, message, details }); return this; }
  note(code, message, details = null) { this.info.push({ level: 'info', code, message, details }); return this; }
  merge(items = []) { for (const item of items) (item.level === 'error' ? this.errors : item.level === 'warning' ? this.warnings : this.info).push(item); return this; }
  toJSON() { return freeze({ target: this.target, ok: this.errors.length === 0, errors: this.errors, warnings: this.warnings, info: this.info, summary: { errors: this.errors.length, warnings: this.warnings.length, info: this.info.length } }); }
}
export default LiveLintReport;

'use strict';

export class CacheLintReport {
  constructor(subject = 'cache-studio') {
    this.subject = subject;
    this.issues = [];
  }

  add(severity, code, message, details = null) {
    this.issues.push(Object.freeze({ severity, code, message, details }));
    return this;
  }

  info(code, message, details = null) {
    return this.add('info', code, message, details);
  }

  warning(code, message, details = null) {
    return this.add('warning', code, message, details);
  }

  error(code, message, details = null) {
    return this.add('error', code, message, details);
  }

  merge(value) {
    for (const issue of value?.issues || value?.errors || []) {
      this.issues.push(Object.freeze({ ...issue }));
    }
    return this;
  }

  get ok() {
    return !this.issues.some((issue) => issue.severity === 'error');
  }

  toJSON() {
    const counts = {};
    for (const issue of this.issues) {
      counts[issue.severity] = (counts[issue.severity] || 0) + 1;
    }
    return Object.freeze({
      ok: this.ok,
      subject: this.subject,
      counts: Object.freeze(counts),
      issues: Object.freeze([...this.issues]),
    });
  }
}

export default CacheLintReport;

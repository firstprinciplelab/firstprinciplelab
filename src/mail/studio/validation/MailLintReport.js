'use strict';

const { clone } = require('../support');

class MailLintReport {
  constructor(options = {}) {
    this.mailable = options.mailable || null;
    this.createdAt = options.createdAt || new Date().toISOString();
    this.issues = [];
    this.metrics = { ...(options.metrics || {}) };
  }

  add(level, code, message, details = null) {
    const normalized = ['error', 'warning', 'info'].includes(String(level)) ? String(level) : 'warning';
    this.issues.push(Object.freeze({
      level: normalized,
      code: String(code || 'MAIL_LINT'),
      message: String(message || ''),
      details: details && typeof details === 'object' ? Object.freeze(clone(details)) : details,
    }));
    return this;
  }

  error(code, message, details) { return this.add('error', code, message, details); }
  warn(code, message, details) { return this.add('warning', code, message, details); }
  info(code, message, details) { return this.add('info', code, message, details); }

  merge(input) {
    const issues = input instanceof MailLintReport ? input.issues : (input?.issues || input || []);
    for (const issue of issues) this.add(issue.level, issue.code, issue.message, issue.details);
    if (input?.metrics) Object.assign(this.metrics, clone(input.metrics));
    return this;
  }

  counts() {
    const counts = { error: 0, warning: 0, info: 0 };
    for (const issue of this.issues) counts[issue.level] = (counts[issue.level] || 0) + 1;
    return counts;
  }

  get ok() { return !this.issues.some((issue) => issue.level === 'error'); }

  toJSON() {
    const counts = this.counts();
    return {
      ok: this.ok,
      mailable: this.mailable,
      createdAt: this.createdAt,
      counts,
      metrics: clone(this.metrics),
      issues: this.issues.map((issue) => clone(issue)),
    };
  }
}

module.exports = MailLintReport;
module.exports.MailLintReport = MailLintReport;

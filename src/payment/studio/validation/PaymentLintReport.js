'use strict';

export class PaymentLintReport {
  constructor(input = {}) { this.definition = input.definition || null; this.story = input.story || null; this.errors = Object.freeze([...(input.errors || [])]); this.warnings = Object.freeze([...(input.warnings || [])]); this.checks = Object.freeze({ ...(input.checks || {}) }); this.ok = this.errors.length === 0; Object.freeze(this); }
  merge(...reports) { const errors = [...this.errors]; const warnings = [...this.warnings]; const checks = { ...this.checks }; for (const report of reports) { errors.push(...(report?.errors || [])); warnings.push(...(report?.warnings || [])); Object.assign(checks, report?.checks || {}); } return new PaymentLintReport({ definition: this.definition, story: this.story, errors, warnings, checks }); }
  toJSON() { return { ok: this.ok, definition: this.definition, story: this.story, errors: [...this.errors], warnings: [...this.warnings], checks: { ...this.checks } }; }
}
export default PaymentLintReport;

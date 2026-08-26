'use strict';

export class ViewLintReport {
  constructor(issues = []) {
    this.issues =
      issues.map(
        (issue) => (
          Object.freeze({
            ...issue,
          })
        ),
      );
  }

  get errors() {
    return this.issues.filter(
      (issue) => (
        issue.severity === 'error'
        || issue.severity
          === 'critical'
      ),
    );
  }

  get warnings() {
    return this.issues.filter(
      (issue) => (
        issue.severity
        === 'warning'
      ),
    );
  }

  get ok() {
    return this.errors.length === 0;
  }

  toJSON() {
    const byCode =
      Object.create(null);

    for (const issue of this.issues) {
      byCode[issue.code] =
        (byCode[issue.code] || 0)
        + 1;
    }

    return {
      ok:
        this.ok,

      errors:
        this.errors.length,

      warnings:
        this.warnings.length,

      total:
        this.issues.length,

      byCode:
        Object.fromEntries(
          Object.entries(byCode)
            .sort(
              ([left], [right]) => (
                left.localeCompare(right)
              ),
            ),
        ),

      issues:
        this.issues,
    };
  }
}

export default ViewLintReport;

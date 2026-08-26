'use strict';

export class ViewPerformanceBudgetAnalyzer {
  constructor(options = {}) {
    this.budgets =
      Object.freeze({
        compileMs:
          Number(
            options.compileMs,
          ) || 100,

        renderMs:
          Number(
            options.renderMs,
          ) || 50,

        outputBytes:
          Number(
            options.outputBytes,
          ) || 32 * 1024 * 1024,

        componentDepth:
          Number(
            options.componentDepth,
          ) || 64,

        includeDepth:
          Number(
            options.includeDepth,
          ) || 64,
      });
  }

  analyze(snapshot = {}) {
    const issues = [];

    const metrics =
      snapshot.metrics
      || snapshot.profile
      || {};

    if (
      Number(metrics.compileMs)
      > this.budgets.compileMs
    ) {
      issues.push({
        code:
          'VIEW_BUDGET_COMPILE',

        severity:
          'warning',

        message:
          'View compile duration exceeds its budget.',
      });
    }

    if (
      Number(metrics.renderMs)
      > this.budgets.renderMs
    ) {
      issues.push({
        code:
          'VIEW_BUDGET_RENDER',

        severity:
          'warning',

        message:
          'View render duration exceeds its budget.',
      });
    }

    if (
      Number(metrics.outputBytes)
      > this.budgets.outputBytes
    ) {
      issues.push({
        code:
          'VIEW_BUDGET_OUTPUT',

        severity:
          'error',

        message:
          'View output exceeds its byte budget.',
      });
    }

    return {
      budgets:
        this.budgets,

      issues,
    };
  }
}

export default ViewPerformanceBudgetAnalyzer;

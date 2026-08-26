'use strict';

export function createSummary() {
  return {
    schemaVersion: 1,
    files: { total: 0, passed: 0, failed: 0, skipped: 0, crashed: 0 },
    tests: { total: 0, passed: 0, failed: 0, skipped: 0, todo: 0, flaky: 0, expectedFailures: 0 },
    snapshots: { matched: 0, added: 0, updated: 0, failed: 0, pruned: 0 },
    coverage: null,
    workers: { started: 0, crashed: 0, restarted: 0 },
    reporters: { failed: 0 },
    durationMs: 0,
    seed: null,
    shard: null,
    interrupted: false,
    success: true,
    exitCode: 0,
    failures: [],
  };
}

export function mergeFileResult(summary, result) {
  summary.files.total++;
  if (result.infrastructureError) {
    summary.files.crashed++;
    summary.files.failed++;
  } else if (result.failed > 0) summary.files.failed++;
  else if (result.passed > 0) summary.files.passed++;
  else summary.files.skipped++;

  summary.tests.total += result.total || (result.tests?.length || 0);
  summary.tests.passed += result.passed || 0;
  summary.tests.failed += result.failed || 0;
  summary.tests.skipped += result.skipped || 0;
  summary.tests.todo += result.todo || 0;
  summary.tests.flaky += result.flaky || 0;
  summary.tests.expectedFailures += result.expectedFailures || 0;
  if (Array.isArray(result.failures)) summary.failures.push(...result.failures);
  if (result.infrastructureError) summary.failures.push(result.infrastructureError);
  return summary;
}

export function finalizeSummary(summary, { failOnFlaky = false } = {}) {
  summary.success = summary.tests.failed === 0
    && summary.files.crashed === 0
    && (summary.snapshots.failed || 0) === 0
    && (summary.reporters?.failed || 0) === 0
    && (summary.failures?.length || 0) === 0;
  if (summary.interrupted) summary.exitCode = 130;
  else if (!summary.success) summary.exitCode = 1;
  else if (failOnFlaky && summary.tests.flaky > 0) summary.exitCode = 2;
  else summary.exitCode = 0;
  return summary;
}

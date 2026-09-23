'use strict';

export function fileRuntime(context = {}) {
  const runtime = context.files || context.fileRuntime || context.runtime?.files || null;
  if (!runtime) {
    const error = new Error('The file commissioning context did not expose a FileRuntime.');
    error.code = 'FILE_COMMISSIONING_RUNTIME_REQUIRED';
    throw error;
  }
  return runtime;
}
export function blocked(summary, evidence = {}, recommendations = []) { return { status: 'BLOCKED', summary, evidence, recommendations }; }
export function pass(summary, evidence = {}, recommendations = []) { return { status: 'PASS', summary, evidence, recommendations }; }
export function fail(summary, evidence = {}, recommendations = []) { return { status: 'FAIL', summary, evidence, recommendations }; }
export function productionEnvironment(config = {}) {
  const value = String(config.environment || process.env.NODE_ENV || 'development').toLowerCase();
  return value === 'production' || value === 'prod';
}
export function criticalReconciliationCounts(inventory = {}) {
  const counts = inventory.counts || {};
  return Number(counts.missingStored || 0)
    + Number(counts.sizeMismatches || 0)
    + Number(counts.duplicateStored || 0);
}


'use strict';
export const silentLogger = Object.freeze({ log() {}, info() {}, warn() {}, error() {}, debug() {} });
export async function waitFor(predicate, options = {}) {
  const timeoutMs = Number(options.timeoutMs || 2000); const intervalMs = Number(options.intervalMs || 10); const started = Date.now();
  while (Date.now() - started < timeoutMs) { if (await predicate()) return true; await new Promise((resolve) => setTimeout(resolve, intervalMs)); }
  throw new Error(options.message || `Condition not met within ${timeoutMs}ms`);
}

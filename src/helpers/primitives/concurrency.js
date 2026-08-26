'use strict';
import { performance } from 'node:perf_hooks';
import { HelperExecutionBudgetError, HelperOperationAbortedError } from '../errors/HelperError.js';
export async function mapConcurrent(iterable, callback, options = {}) {
  const values = Array.isArray(iterable) ? iterable : [...iterable]; const concurrency = Math.max(1, Math.min(values.length || 1, Math.trunc(Number(options.concurrency || 8)))); const results = new Array(values.length); let cursor = 0; let failure = null;
  async function worker() { while (!failure) { const index = cursor++; if (index >= values.length) return; if (options.signal?.aborted) { failure = options.signal.reason instanceof Error ? options.signal.reason : new HelperOperationAbortedError(); return; } try { results[index] = await callback(values[index], index, { signal: options.signal }); } catch (error) { if (options.stopOnError !== false) { failure = error; return; } results[index] = options.errorValue?.(error, index) ?? error; } } }
  await Promise.all(Array.from({ length: concurrency }, worker)); if (failure) throw failure; return results;
}
export async function eachConcurrent(iterable, callback, options = {}) { await mapConcurrent(iterable, async (value, index, context) => { await callback(value, index, context); return undefined; }, options); }
export async function filterConcurrent(iterable, callback, options = {}) { const values = Array.isArray(iterable) ? iterable : [...iterable]; const selected = await mapConcurrent(values, callback, options); return values.filter((_value, index) => selected[index]); }
export async function cooperativeForEach(iterable, callback, options = {}) {
  const budgetMs = Math.max(0.1, Number(options.budgetMs || 6)); const maxPerSlice = Math.max(1, Math.trunc(Number(options.maxPerSlice || 256))); const deadlineAt = options.deadlineAt || null; let processed = 0; let started = performance.now();
  for (const value of iterable) {
    if (options.signal?.aborted) throw options.signal.reason instanceof Error ? options.signal.reason : new HelperOperationAbortedError();
    if (deadlineAt && Date.now() >= deadlineAt) throw new HelperExecutionBudgetError('Cooperative iteration deadline expired.');
    await callback(value, processed++);
    if (processed % maxPerSlice === 0 || performance.now() - started >= budgetMs) { await yieldToEventLoop(options); started = performance.now(); }
  }
  return processed;
}
export function yieldToEventLoop(options = {}) { return new Promise((resolve) => { if (options.mode === 'timeout') { const timer = setTimeout(resolve, 0); if (options.ref === false) timer.unref?.(); } else if (typeof setImmediate === 'function') { const immediate = setImmediate(resolve); if (options.ref === false) immediate.unref?.(); } else setTimeout(resolve, 0); }); }

'use strict';

import { Readable } from 'node:stream';
import { createRNFS } from '../RNFS.js';
import { BaseDriver } from '../drivers/BaseDriver.js';
import { readStreamBuffer } from '../utils/stream.js';
import { RNFSError } from '../errors.js';

export function createTestRNFS(options = {}) {
  return createRNFS({
    ...options,
    compatibility: { profile: 'strict', ...(options.compatibility || {}) },
    audit: { enabled: false, ...(options.audit || {}) },
    metrics: { enabled: true, historyLimit: 128, maxSeries: 256, ...(options.metrics || {}) },
    execution: {
      maxConcurrent: 8,
      maxQueued: 32,
      maxInFlightBytes: 16 * 1024 * 1024,
      maxQueuedBytes: 32 * 1024 * 1024,
      defaultTimeoutMs: 5_000,
      ...(options.execution || {}),
    },
    metadata: { driver: 'memory', maxRecords: 10_000, ...(options.metadata || {}) },
    mounts: {
      memory: { driver: 'memory', maxBytes: 8 * 1024 * 1024, maxTotalBytes: 64 * 1024 * 1024 },
      ...(options.mounts || {}),
    },
  });
}

export async function collectStream(stream, options = {}) {
  const maxBytes = Number(options.maxBytes);
  if (!Number.isFinite(maxBytes) || maxBytes <= 0) {
    throw new TypeError('collectStream requires an explicit positive maxBytes limit.');
  }
  return readStreamBuffer(stream, { maxBytes, signal: options.signal });
}

export function readableFrom(value) {
  if (value && typeof value.pipe === 'function') return value;
  return Readable.from([value == null ? '' : value]);
}

/**
 * Deterministic test wrapper that can fail, delay, or mutate selected driver
 * calls without changing the wrapped driver's public contract.
 */
export class FaultInjectionDriver extends BaseDriver {
  constructor(driver, plan = {}) {
    if (!driver) throw new TypeError('FaultInjectionDriver requires a driver.');
    super({
      name: `fault:${driver.name || driver.constructor?.name || 'driver'}`,
      capabilities: driver.capabilities || [],
      capabilityDetails: driver.capabilityDetails || {},
      readOnly: driver.readOnly === true,
    });
    this.driver = driver;
    this.plan = normalizePlan(plan);
    this.calls = new Map();
    this.readOnly = driver.readOnly === true;
  }

  count(operation) { return this.calls.get(String(operation)) || 0; }
  reset() { this.calls.clear(); return this; }

  async boot(options) { return this.driver.boot?.(options); }
  async init(options) { return this.driver.init?.(options); }
  async close(options) { return this.driver.close?.(options); }
  async healthCheck(options) { return this.driver.healthCheck?.(options) || { ok: true }; }

  async _invoke(operation, args) {
    const count = this.count(operation) + 1;
    this.calls.set(operation, count);
    const rule = this.plan[operation] || this.plan['*'] || null;
    if (rule?.delayMs > 0) await delay(rule.delayMs, args?.signal);
    if (shouldFail(rule, count, 'before')) throw injectedError(operation, count, rule);
    const method = this.driver?.[operation];
    if (typeof method !== 'function') throw new RNFSError(`Wrapped driver does not implement ${operation}().`, {
      code: 'RNFS_CAPABILITY_UNSUPPORTED',
      status: 501,
    });
    const result = await method.call(this.driver, args);
    if (shouldFail(rule, count, 'after')) throw injectedError(operation, count, rule, { committed: true });
    return typeof rule?.transform === 'function' ? rule.transform(result, { operation, count, args }) : result;
  }
}

for (const operation of [
  'read', 'write', 'append', 'copy', 'move', 'remove', 'mkdir', 'exists', 'stat', 'list', 'presign',
  'createMultipart', 'uploadPart', 'completeMultipart', 'abortMultipart',
]) {
  Object.defineProperty(FaultInjectionDriver.prototype, operation, {
    configurable: false,
    enumerable: false,
    writable: false,
    value: function invoke(args = {}) { return this._invoke(operation, args); },
  });
}

function normalizePlan(plan) {
  const output = {};
  for (const [operation, value] of Object.entries(plan || {})) {
    output[operation] = typeof value === 'number' ? { failAt: [value] } : { ...(value || {}) };
  }
  return Object.freeze(output);
}

function shouldFail(rule, count, phase) {
  if (!rule || String(rule.phase || 'before') !== phase) return false;
  if (rule.always === true) return true;
  if (Array.isArray(rule.failAt)) return rule.failAt.map(Number).includes(count);
  if (rule.failAt != null) return Number(rule.failAt) === count;
  if (rule.afterCalls != null) return count > Number(rule.afterCalls);
  return false;
}

function injectedError(operation, count, rule, details = {}) {
  return new RNFSError(rule.message || `Injected ${operation} failure at call ${count}.`, {
    code: rule.code || 'RNFS_FAULT_INJECTED',
    status: Number(rule.status) || 503,
    retryable: rule.retryable === true,
    committed: details.committed === true,
    details: { operation, count, phase: rule.phase || 'before', ...(rule.details || {}) },
  });
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    let timer;
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason instanceof Error ? signal.reason : Object.assign(new Error('Fault delay aborted.'), { name: 'AbortError', code: 'ABORT_ERR' }));
    };
    if (signal?.aborted) return onAbort();
    signal?.addEventListener('abort', onAbort, { once: true });
    timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, Math.max(0, Number(ms) || 0));
  });
}

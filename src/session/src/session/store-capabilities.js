'use strict';

// src/session/store-capabilities.js
// Capability negotiation prevents silently weakening requested guarantees.

import { SessionConfigurationError } from './errors.js';

export const SESSION_STORE_CAPABILITIES = Symbol.for('rawnode.session.store.capabilities');

const DEFAULTS = Object.freeze({
  stateful: true,
  ttl: false,
  touch: false,
  atomicCompareAndSwap: false,
  atomicRotate: false,
  atomicIncrement: false,
  distributedLock: false,
  bulkDestroy: false,
  durable: false,
  shared: false,
  encryptionAtRest: false,
  ownsClient: false,
  consistencyScope: 'process',
  maxRecordBytes: null,
});

export function defineStoreCapabilities(store, capabilities = {}) {
  if (!store || typeof store !== 'object') return store;
  const value = Object.freeze({ ...DEFAULTS, ...capabilities });
  Object.defineProperty(store, SESSION_STORE_CAPABILITIES, {
    configurable: true,
    enumerable: false,
    writable: false,
    value,
  });
  return store;
}

export function storeCapabilities(store) {
  if (!store) return Object.freeze({ ...DEFAULTS, stateful: false, consistencyScope: 'none' });
  if (typeof store.capabilities === 'function') {
    const value = store.capabilities();
    return Object.freeze({ ...DEFAULTS, ...(value || {}) });
  }
  return store[SESSION_STORE_CAPABILITIES] || Object.freeze({
    ...DEFAULTS,
    ttl: typeof store.ttl === 'function',
    touch: typeof store.touch === 'function',
    atomicCompareAndSwap: typeof store.compareAndSwap === 'function',
    atomicRotate: typeof store.rotate === 'function',
    distributedLock: typeof store.withLock === 'function',
  });
}

export function assertStoreGuarantees(store, configuration, options = {}) {
  const caps = storeCapabilities(store);
  const strict = configuration?.profile === 'strict' || configuration?.failFast === true || options.strict === true;
  const failures = [];

  if (configuration?.conflict !== 'last-write-wins' && !caps.atomicCompareAndSwap) {
    failures.push('atomicCompareAndSwap');
  }
  if (configuration?.concurrency?.lock === true && !caps.distributedLock && caps.shared) {
    failures.push('distributedLock');
  }

  if (failures.length && strict) {
    throw new SessionConfigurationError(`Session store cannot provide required guarantees: ${failures.join(', ')}.`, {
      code: 'SESSION_STORE_CAPABILITY_MISSING',
      details: { failures, capabilities: caps },
    });
  }

  return { ok: failures.length === 0, failures, capabilities: caps };
}

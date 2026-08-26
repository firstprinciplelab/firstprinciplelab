'use strict';

import { FOUNDATION_INVOCATION_STORAGE } from '../context/HelperContextAdapter.js';
import { HelperContextUnavailableError } from '../errors/HelperError.js';

export const HELPER_RUNTIME_REGISTRY = Symbol.for('rawnode.helpers.runtime.registry');

function store() {
  let value = globalThis[HELPER_RUNTIME_REGISTRY];
  if (value?.runtimes instanceof Set) return value;
  value = { runtimes: new Set(), byApp: new WeakMap() };
  try {
    Object.defineProperty(globalThis, HELPER_RUNTIME_REGISTRY, {
      configurable: false,
      enumerable: false,
      writable: false,
      value,
    });
  } catch {
    globalThis[HELPER_RUNTIME_REGISTRY] ||= value;
    value = globalThis[HELPER_RUNTIME_REGISTRY];
  }
  return value;
}

export function registerHelperRuntime(runtime) {
  const registry = store();
  registry.runtimes.add(runtime);
  if (runtime.app && (typeof runtime.app === 'object' || typeof runtime.app === 'function')) {
    registry.byApp.set(runtime.app, runtime);
  }
  return () => unregisterHelperRuntime(runtime);
}

export function unregisterHelperRuntime(runtime) {
  const registry = store();
  const removed = registry.runtimes.delete(runtime);
  if (
    runtime?.app
    && (typeof runtime.app === 'object' || typeof runtime.app === 'function')
    && registry.byApp.get(runtime.app) === runtime
  ) {
    registry.byApp.delete(runtime.app);
  }
  return removed;
}

export function locateHelperRuntime(options = {}) {
  if (options.runtime) {
    if (options.runtime.state === 'closed') {
      throw unavailable(options, 'HELPER_RUNTIME_CLOSED', 0);
    }
    return options.runtime;
  }

  const registry = store();
  let invocation = null;
  try {
    invocation = globalThis[FOUNDATION_INVOCATION_STORAGE]?.getStore?.() || null;
  } catch {}

  if (invocation?.helperRuntime && invocation.helperRuntime.state !== 'closed') {
    return invocation.helperRuntime;
  }

  const application = invocation?.app || invocation?.application || options.app || null;
  if (application) {
    const direct = registry.byApp.get(application);
    if (direct && direct.state !== 'closed') return direct;
    // An explicit or invocation-owned application must never fall through to an
    // unrelated process-wide singleton runtime.
    throw unavailable(options, 'HELPER_RUNTIME_UNAVAILABLE', 0);
  }

  const active = [...registry.runtimes].filter(
    (runtime) => runtime.state !== 'closed' && runtime.contextAdapter?.isActive?.(),
  );
  if (active.length === 1) return active[0];
  if (active.length > 1) throw unavailable(options, 'HELPER_RUNTIME_AMBIGUOUS', active.length);

  const available = [...registry.runtimes].filter((runtime) => runtime.state !== 'closed');
  if (available.length === 1 && available[0].profile?.allowSingleRuntimeFallback !== false) {
    return available[0];
  }
  throw unavailable(
    options,
    available.length ? 'HELPER_RUNTIME_AMBIGUOUS' : 'HELPER_RUNTIME_UNAVAILABLE',
    available.length,
  );
}

export function helperRuntimeSnapshot() {
  return Object.freeze(
    [...store().runtimes].map((runtime) => runtime.snapshot?.() || { state: runtime.state }),
  );
}

function unavailable(options, code, runtimes) {
  return new HelperContextUnavailableError(options.helper || 'runtime', {
    code,
    details: { runtimes },
  });
}

'use strict';

import { SignalManager } from './SignalManager.js';

const LEGACY_REGISTRATION = Symbol.for('rawnode.colors.legacy.registration');
const legacySignals = new SignalManager({ signals: ['SIGINT', 'SIGTERM', 'SIGHUP'] });

const finalizer = typeof FinalizationRegistry === 'function'
  ? new FinalizationRegistry((dispose) => {
      try { dispose?.(); } catch {}
    })
  : null;

const processCleanups = new Set();
let processCleanupInstalled = false;

function reportCleanupError(error) {
  queueMicrotask(() => {
    try {
      process.emitWarning?.(error, { code: 'RAWNODE_COLORS_LEGACY_CLEANUP' });
    } catch {}
  });
}

function runProcessCleanups(reason) {
  for (const callback of Array.from(processCleanups)) {
    try {
      const result = callback(reason);
      if (result && typeof result.then === 'function') {
        Promise.resolve(result).catch(reportCleanupError);
      }
    } catch (error) {
      reportCleanupError(error);
    }
  }
}

function installProcessCleanupHandlers() {
  if (processCleanupInstalled) return;
  processCleanupInstalled = true;

  // One shared handler is used for every legacy component. The monitor event
  // observes uncaught exceptions without changing Node's normal crash policy.
  process.once('exit', () => runProcessCleanups('exit'));
  process.on('uncaughtExceptionMonitor', () => runProcessCleanups('uncaughtException'));
}

function markInterrupted(signal) {
  if (process.exitCode != null) return;
  const exitCodes = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 };
  process.exitCode = exitCodes[signal] ?? 1;
}

function canReplaceMethod(target, name) {
  const own = Object.getOwnPropertyDescriptor(target, name);
  if (own) return own.configurable !== false && own.writable !== false;
  return Object.isExtensible(target);
}

/**
 * Register an existing legacy controller with the centralized RawNode signal
 * coordinator. Manual stop/dispose calls unregister immediately, while a
 * subsequent start() safely re-arms the controller. This preserves the public
 * controller shape and avoids one process listener—or one permanent callback—
 * per animation instance.
 *
 * @param {object|Function} controller
 * @param {string} [method='stop']
 * @param {any[]} [args=[]]
 * @returns {() => void}
 */
export function registerLegacyController(controller, method = 'stop', args = []) {
  if (!controller || (typeof controller !== 'object' && typeof controller !== 'function')) {
    return () => {};
  }

  const existing = controller[LEGACY_REGISTRATION];
  if (existing && typeof existing.dispose === 'function') return existing.dispose;

  const cleanupName = String(method || 'stop');
  const cleanupArgs = Array.isArray(args) ? args.slice() : [];
  const originalCleanup = typeof controller[cleanupName] === 'function'
    ? controller[cleanupName]
    : null;
  const originalStart = typeof controller.start === 'function'
    ? controller.start
    : null;

  const reference = typeof WeakRef === 'function'
    ? new WeakRef(controller)
    : { deref: () => controller };

  let active = false;
  let disposed = false;
  let signalOff = null;
  const finalizerToken = {};

  const disarm = () => {
    if (!active) return;
    active = false;
    const off = signalOff;
    signalOff = null;
    try { off?.(); } catch {}
  };

  const arm = () => {
    if (disposed || active) return;
    active = true;
    signalOff = legacySignals.register((signal) => {
      const target = reference.deref();
      if (!target) {
        disarm();
        return;
      }

      try {
        const cleanup = target?.[cleanupName];
        if (typeof cleanup === 'function') {
          const result = cleanup.apply(target, cleanupArgs);
          if (result && typeof result.then === 'function') {
            Promise.resolve(result).catch(reportCleanupError);
          }
        }
      } finally {
        markInterrupted(signal);
      }
    });
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    disarm();
    finalizer?.unregister(finalizerToken);

    const target = reference.deref();
    try {
      if (target?.[LEGACY_REGISTRATION]?.dispose === dispose) {
        delete target[LEGACY_REGISTRATION];
      }
    } catch {}
  };

  const registration = Object.freeze({ arm, disarm, dispose });
  try {
    Object.defineProperty(controller, LEGACY_REGISTRATION, {
      configurable: true,
      enumerable: false,
      writable: false,
      value: registration,
    });
  } catch {
    // Non-extensible controllers still receive centralized signal cleanup;
    // they simply cannot auto-disarm through a wrapped method.
  }

  if (originalCleanup && canReplaceMethod(controller, cleanupName)) {
    try {
      Object.defineProperty(controller, cleanupName, {
        configurable: true,
        enumerable: Object.prototype.propertyIsEnumerable.call(controller, cleanupName),
        writable: true,
        value: function legacyManagedCleanup(...callArgs) {
          try {
            return originalCleanup.apply(this, callArgs);
          } finally {
            disarm();
          }
        },
      });
    } catch {}
  }

  if (
    cleanupName !== 'start' &&
    originalStart &&
    canReplaceMethod(controller, 'start')
  ) {
    try {
      Object.defineProperty(controller, 'start', {
        configurable: true,
        enumerable: Object.prototype.propertyIsEnumerable.call(controller, 'start'),
        writable: true,
        value: function legacyManagedStart(...callArgs) {
          const result = originalStart.apply(this, callArgs);
          arm();
          return result;
        },
      });
    } catch {}
  }

  arm();
  finalizer?.register(controller, dispose, finalizerToken);
  return dispose;
}

/**
 * Register signal-driven compatibility cleanup. One shared SignalManager owns
 * the actual process listeners, regardless of how many callbacks are active.
 *
 * @param {(signal:string) => any} callback
 * @returns {() => void}
 */
export function registerLegacyCleanup(callback) {
  if (typeof callback !== 'function') return () => {};
  return legacySignals.register((signal) => {
    try {
      return callback(signal);
    } finally {
      markInterrupted(signal);
    }
  });
}

/**
 * Register cleanup for normal process exit and uncaught-exception observation.
 * The shared monitor never swallows, rethrows, or otherwise changes the host
 * application's error policy.
 *
 * @param {(reason:string) => any} callback
 * @returns {() => void}
 */
export function registerLegacyProcessCleanup(callback) {
  if (typeof callback !== 'function') return () => {};
  installProcessCleanupHandlers();
  processCleanups.add(callback);
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    processCleanups.delete(callback);
  };
}

export function legacyLifecycleSnapshot() {
  return Object.freeze({
    signals: SignalManager.snapshot(['SIGINT', 'SIGTERM', 'SIGHUP']),
    processCleanups: processCleanups.size,
    processCleanupInstalled,
  });
}

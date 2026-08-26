'use strict';

import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Invocation-scoped console boot intent.
 *
 * The AsyncLocalStorage instance is shared through Symbol.for() so every
 * RawNode module observes the same context even when the file is reached
 * through different package aliases or compatibility entrypoints.
 */
export const CONSOLE_BOOT_STORAGE = Symbol.for('rawnode.console.boot.storage');
export const CONSOLE_BOOT_INTENT = Symbol.for('rawnode.console.boot.intent');

function sharedStorage() {
  const current = globalThis[CONSOLE_BOOT_STORAGE];
  if (current instanceof AsyncLocalStorage) return current;

  const storage = new AsyncLocalStorage();
  try {
    Object.defineProperty(globalThis, CONSOLE_BOOT_STORAGE, {
      configurable: false,
      enumerable: false,
      writable: false,
      value: storage,
    });
  } catch {
    // Another module graph may have installed the shared storage between the
    // read and defineProperty calls. Prefer that instance when available.
    return globalThis[CONSOLE_BOOT_STORAGE] instanceof AsyncLocalStorage
      ? globalThis[CONSOLE_BOOT_STORAGE]
      : storage;
  }
  return storage;
}

const storage = sharedStorage();

export function normalizeConsoleBootIntent(input = {}) {
  const command = String(input.command || 'console').trim().toLowerCase() || 'console';
  const profile = String(input.profile || 'application').trim().toLowerCase() || 'application';
  return Object.freeze({
    runtime: 'console',
    command,
    profile,
    allowTransportStart: input.allowTransportStart === true,
    correlationId: input.correlationId == null ? null : String(input.correlationId),
    tenant: input.tenant == null ? null : String(input.tenant),
    startedAt: Number.isFinite(Number(input.startedAt)) ? Number(input.startedAt) : Date.now(),
    metadata: Object.freeze({ ...(input.metadata || {}) }),
  });
}

/** Run work inside a console-owned boot context without mutating process.env. */
export function runWithConsoleBootIntent(intent, callback) {
  if (typeof callback !== 'function') throw new TypeError('runWithConsoleBootIntent() requires a callback.');
  const normalized = normalizeConsoleBootIntent(intent);
  return storage.run(normalized, callback);
}

/** Return the current invocation intent, or a compatibility app marker. */
export function currentConsoleBootIntent(app = null) {
  const active = storage.getStore();
  if (active) return active;
  const fallback = app?.[CONSOLE_BOOT_INTENT];
  return fallback && typeof fallback === 'object' ? fallback : null;
}

export function isConsoleInvocation(app = null) {
  return currentConsoleBootIntent(app)?.runtime === 'console';
}

/**
 * Transport providers use this guard before any implicit listen()/start().
 * Explicit command-owned starts, such as ServeCommand, remain unaffected.
 */
export function allowsTransportAutoStart(app = null) {
  const intent = currentConsoleBootIntent(app);
  return !intent || intent.allowTransportStart === true;
}

export default {
  CONSOLE_BOOT_STORAGE,
  CONSOLE_BOOT_INTENT,
  normalizeConsoleBootIntent,
  runWithConsoleBootIntent,
  currentConsoleBootIntent,
  isConsoleInvocation,
  allowsTransportAutoStart,
};

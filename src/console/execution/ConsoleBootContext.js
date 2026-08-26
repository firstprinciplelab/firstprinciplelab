'use strict';

import {
  APPLICATION_INVOCATION_CONTEXT,
  allowsBackgroundAutoStart,
  allowsBackgroundStart,
  allowsTransportAutoStart,
  allowsTransportStart,
  assertBackgroundStartAllowed,
  assertTransportStartAllowed,
  clearApplicationInvocationContext,
  currentInvocationContext,
  installApplicationInvocationContext,
  isConsoleInvocation,
  normalizeInvocationContext,
  runWithInvocationContext,
} from '../../foundation/lifecycle/InvocationContext.js';
import { isExplicitServerCommand } from '../contracts/CommandRuntimePolicy.js';

export const CONSOLE_BOOT_STORAGE = Symbol.for('rawnode.foundation.invocation.storage');
export const CONSOLE_BOOT_INTENT = APPLICATION_INVOCATION_CONTEXT;

export function normalizeConsoleBootIntent(input = {}, parent = null) {
  return normalizeInvocationContext({
    ...input,
    kind: 'console',
    runtime: 'console',
    processMode: input.processMode || 'finite',
    allowTransportStart: input.allowTransportStart === true,
    allowTransportAutoStart: input.allowTransportAutoStart === true,
    allowBackgroundStart: input.allowBackgroundStart === true,
    allowBackgroundAutoStart: input.allowBackgroundAutoStart === true,
  }, parent);
}

export function runWithConsoleBootIntent(intent, callback) {
  return runWithInvocationContext(normalizeConsoleBootIntent(intent), callback);
}

export function currentConsoleBootIntent(app = null) {
  const context = currentInvocationContext(app);
  return context?.kind === 'console' ? context : null;
}

export { isConsoleInvocation, allowsTransportStart, allowsTransportAutoStart };
export { allowsBackgroundStart, allowsBackgroundAutoStart };
export { assertTransportStartAllowed, assertBackgroundStartAllowed };
export { installApplicationInvocationContext, clearApplicationInvocationContext };

export function isConsoleServerCommand(command) {
  return isExplicitServerCommand(command);
}

/**
 * Boot every provider required by a console command while denying all implicit
 * network listener starts. Background ownership remains a separate dimension:
 * finite commands keep it denied, while an explicitly long-running command may
 * initialize its process handlers, telemetry, or watcher runtime.
 */
export function runWithConsoleApplicationBootEmbargo(app, intent = {}, callback) {
  const outer = normalizeConsoleBootIntent(intent, currentConsoleBootIntent(app));
  const embargo = normalizeConsoleBootIntent({
    ...outer,
    allowTransportStart: false,
    allowTransportAutoStart: false,
    allowBackgroundStart: outer.allowBackgroundStart === true,
    allowBackgroundAutoStart: outer.allowBackgroundAutoStart === true,
    metadata: { ...(outer.metadata || {}), applicationBootEmbargo: true, transportEmbargo: true },
  }, outer);
  installApplicationInvocationContext(app, embargo);
  return runWithInvocationContext(embargo, async () => {
    try { return await callback(); }
    finally { installApplicationInvocationContext(app, outer); }
  });
}

export function runWithConsoleTransportStartPermission(app, callback, options = {}) {
  const active = currentConsoleBootIntent(app);
  const allowed = normalizeConsoleBootIntent({
    ...(active || {}),
    command: options.command || active?.command || 'serve',
    processMode: options.processMode || active?.processMode || 'long-running',
    allowTransportStart: true,
    allowTransportAutoStart: options.allowTransportAutoStart === true,
    allowBackgroundStart: options.allowBackgroundStart ?? true,
    allowBackgroundAutoStart: options.allowBackgroundAutoStart ?? true,
    metadata: { ...(active?.metadata || {}), explicitTransportHandoff: true },
  }, active);
  installApplicationInvocationContext(app, allowed);
  return runWithInvocationContext(allowed, async () => {
    try { return await callback(); }
    finally {
      if (active) installApplicationInvocationContext(app, active);
      else clearApplicationInvocationContext(app);
    }
  });
}

export function runWithConsoleServerHandoff(app, intent, callback) {
  const active = currentConsoleBootIntent(app);
  const command = intent?.command || active?.command || 'serve';
  const explicitlyOwned = active?.command === String(command).toLowerCase()
    && active?.allowTransportStart === true;
  if (!isConsoleServerCommand(command) && !explicitlyOwned) {
    const error = new Error(`Console command [${command}] does not own RawNode network transports.`);
    error.name = 'ConsoleTransportOwnershipError';
    error.code = 'CONSOLE_TRANSPORT_OWNERSHIP_DENIED';
    error.exitCode = 5;
    throw error;
  }
  return runWithConsoleTransportStartPermission(app, callback, {
    ...intent,
    command,
    processMode: 'long-running',
  });
}

export default {
  CONSOLE_BOOT_STORAGE,
  CONSOLE_BOOT_INTENT,
  normalizeConsoleBootIntent,
  runWithConsoleBootIntent,
  currentConsoleBootIntent,
  isConsoleInvocation,
  isConsoleServerCommand,
  allowsTransportStart,
  allowsTransportAutoStart,
  allowsBackgroundStart,
  allowsBackgroundAutoStart,
  assertTransportStartAllowed,
  assertBackgroundStartAllowed,
  runWithConsoleApplicationBootEmbargo,
  runWithConsoleTransportStartPermission,
  runWithConsoleServerHandoff,
};


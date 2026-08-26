'use strict';

import {
  runWithConsoleServerHandoff,
  runWithConsoleTransportStartPermission,
} from './ConsoleBootContext.js';
import { runOutsideInvocation } from './InvocationStore.js';
import { runOutsideProcessExitGuard } from './ProcessExitGuard.js';
import { runOutsideOutputCapture } from '../io/OutputCapture.js';

/**
 * Authorize and detach one deliberate long-lived server start.
 *
 * The callback is executed outside every short-lived console AsyncLocalStorage
 * scope. Network listeners, timers, workers, and request handlers created by
 * the callback therefore belong to the application—not to the CLI command that
 * launched it. Authorization still happens before any scope is left.
 */
export async function runWithDetachedServerStart(app, callback, options = {}) {
  if (typeof callback !== 'function') {
    throw new TypeError('runWithDetachedServerStart() requires a callback.');
  }

  const operation = options.operation || 'transport.start';
  return await runWithConsoleTransportStartPermission(app, async () => (
    await runWithConsoleServerHandoff(app, async () => (
      await runOutsideInvocation(async () => (
        await runOutsideProcessExitGuard(async () => (
          await runOutsideOutputCapture(callback)
        ))
      ))
    ), { operation: `${operation}.handoff` })
  ), { operation });
}

export default runWithDetachedServerStart;

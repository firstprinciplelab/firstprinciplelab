'use strict';

import { runWithConsoleServerHandoff } from './ConsoleBootContext.js';
import { runOutsideInvocation } from './InvocationStore.js';
import { runOutsideProcessExitGuard } from './ProcessExitGuard.js';
import { runOutsideOutputCapture } from '../io/OutputCapture.js';

/**
 * Authorize and detach one deliberate long-lived server start.
 *
 * The callback is executed outside every short-lived console execution scope.
 * Listener authorization is still established first through the shared
 * invocation context, and the Application fallback keeps that authorization
 * visible while the detached server constructs its sockets and workers.
 */
export async function runWithDetachedServerStart(app, callback, options = {}) {
  if (typeof callback !== 'function') {
    throw new TypeError('runWithDetachedServerStart() requires a callback.');
  }

  return await runWithConsoleServerHandoff(app, {
    command: options.command || 'serve',
    processMode: 'long-running',
    allowBackgroundStart: options.allowBackgroundStart ?? true,
    allowBackgroundAutoStart: options.allowBackgroundAutoStart ?? true,
    metadata: {
      operation: options.operation || 'transport.start',
      detachedServerStart: true,
      ...(options.metadata || {}),
    },
  }, async () => await runOutsideInvocation(async () => (
    await runOutsideProcessExitGuard(async () => (
      await runOutsideOutputCapture(callback)
    ))
  )));
}

export default runWithDetachedServerStart;

'use strict';

import { SignalManager } from '../execution/SignalManager.js';
import { BootProfileResolver } from '../execution/BootProfileResolver.js';
import { CommandResult } from '../contracts/CommandResult.js';
import { ExitCode } from '../contracts/ExitCode.js';
import { installRuntimeStartGuard } from '../../foundation/lifecycle/RuntimeStartGuard.js';
import { commandRuntimePolicy } from '../contracts/CommandRuntimePolicy.js';
import { runWithConsoleBootIntent } from '../execution/ConsoleBootContext.js';

/** Process-owning launcher. Kernel and manager remain embeddable and never exit. */
export class ConsoleLauncher {
  constructor(options = {}) {
    this.application = options.application || options.app || null;
    this.createApplication = options.createApplication || null;
    this.bootResolver = options.bootResolver || new BootProfileResolver({
      application: this.application,
      createApplication: this.createApplication,
      defaultProfile: options.defaultBootProfile || 'application',
      suppressLifecycleOutput: options.suppressLifecycleOutput,
      discoverProviders: options.discoverProviders,
    });
    this.shutdown = options.shutdown !== false;
    this.signalManager = options.signalManager || new SignalManager({
      enabled: options.signals !== false,
      signals: options.gracefulSignals || ['SIGINT', 'SIGTERM'],
      command: 'console',
    });
  }

  async run(argv = process.argv, options = {}) {
    installRuntimeStartGuard();
    const commandHint = preliminaryCommandName(argv);
    const registrationPolicy = commandRuntimePolicy({ name: commandHint || 'list' });
    this.signalManager.reset(commandHint || 'console').install();
    let app = null;
    let manager = null;
    let result = null;

    try {
      app = await this.bootResolver.applicationInstance({
        signal: this.signalManager.signal,
        command: commandHint || 'console',
      });

      // Identify the invocation before provider registration. Registration is
      // side-effect free for every command, including serve: providers may bind
      // services and command descriptors, but cannot start listeners, watchers,
      // workers, subscribers, or process handlers until capability boot.
      const registrationIntent = this.bootResolver.intentFor({ meta: registrationPolicy }, {
        command: commandHint || 'console',
        allowTransportStart: false,
        allowTransportAutoStart: false,
        allowBackgroundStart: false,
        allowBackgroundAutoStart: false,
        metadata: { registrationOnly: true, preliminaryCommand: commandHint || null },
      });
      await runWithConsoleBootIntent(registrationIntent, () => this.bootResolver.prepare({
        signal: this.signalManager.signal,
        command: commandHint || 'console',
        registrationOnly: true,
      }));

      manager = options.manager || resolve(app, 'console.manager') || resolve(app, 'console');
      if (!manager || typeof manager.run !== 'function') {
        throw new TypeError(
          'RawNode Console manager is not registered after registration-only preparation. ' +
          'Ensure the canonical ConsoleServiceProvider is present.',
        );
      }

      result = await manager.run(argv, {
        ...options,
        signal: this.signalManager.signal,
        signalManager: this.signalManager,
        bootResolver: this.bootResolver,
        setProcessExitCode: false,
      });
      process.exitCode = result.exitCode;
      return result;
    } catch (error) {
      result = CommandResult.failure(error, {
        command: 'console',
        exitCode: error?.exitCode ?? ExitCode.FAILURE,
        stack: options.verbose === true,
      });
      process.exitCode = result.exitCode;
      if (options.renderFailure !== false) {
        const text = options.json
          ? `${JSON.stringify(result.toJSON())}
`
          : `[RawNode Console] ${result.message || error?.message || error}
`;
        process.stderr.write(text);
      }
      return result;
    } finally {
      // Command cancellation and application teardown are different phases.
      // Never pass an already-aborted SIGINT/SIGTERM signal into provider
      // teardown, otherwise the very shutdown triggered by that signal may be
      // cancelled before sockets, workers, and subscribers close.
      this.signalManager.close();
      try { await manager?.close?.(); } catch {}
      if (this.shutdown && options.shutdown !== false) {
        try { await this.bootResolver.shutdown({ signal: options.shutdownSignal || null }); } catch {}
      }
    }
  }
}

function preliminaryCommandName(argv = process.argv) {
  const values = Array.isArray(argv) ? argv.slice(2) : [];
  const optionsWithValues = new Set([
    '--cwd', '--env', '--profile', '--config', '--format', '--ansi',
    '--manifest', '--timeout', '--tenant', '--correlation-id',
  ]);
  for (let index = 0; index < values.length; index++) {
    const token = String(values[index] || '').trim();
    if (!token) continue;
    if (token === '--') return String(values[index + 1] || '').trim().toLowerCase() || null;
    if (token.startsWith('-')) {
      if (!token.includes('=') && optionsWithValues.has(token)) index++;
      continue;
    }
    return token.toLowerCase();
  }
  return null;
}

function resolve(app, key) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; }
  catch { return null; }
}

export default ConsoleLauncher;

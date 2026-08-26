'use strict';

import { SignalManager } from '../execution/SignalManager.js';
import { BootProfileResolver } from '../execution/BootProfileResolver.js';
import { CommandResult } from '../contracts/CommandResult.js';
import { ExitCode } from '../contracts/ExitCode.js';

/** Process-owning launcher. Kernel and manager remain embeddable and never exit. */
export class ConsoleLauncher {
  constructor(options = {}) {
    this.application = options.application || options.app || null;
    this.createApplication = options.createApplication || null;
    this.bootResolver = options.bootResolver || new BootProfileResolver({
      application: this.application,
      createApplication: this.createApplication,
      defaultProfile: options.defaultBootProfile || 'application',
    });
    this.shutdown = options.shutdown !== false;
    this.signalManager = options.signalManager || new SignalManager({
      enabled: options.signals !== false,
      signals: options.gracefulSignals || ['SIGINT', 'SIGTERM'],
      command: 'console',
    });
  }

  async run(argv = process.argv, options = {}) {
    this.signalManager.reset('console').install();
    let app = null;
    let manager = null;
    let result = null;
    try {
      // Construct the application without forcing a full boot. The Kernel will
      // apply the selected command's declared boot profile. Applications that
      // register providers only during boot retain a compatibility fallback.
      app = await this.bootResolver.applicationInstance({ signal: this.signalManager.signal, command: 'console' });
      manager = options.manager || resolve(app, 'console.manager') || resolve(app, 'console');
      if (!manager || typeof manager.run !== 'function') {
        app = await this.bootResolver.boot({ boot: 'application', name: 'console' }, {
          signal: this.signalManager.signal,
          command: 'console',
        });
        manager = options.manager || resolve(app, 'console.manager') || resolve(app, 'console');
      }
      if (!manager || typeof manager.run !== 'function') {
        throw new TypeError('RawNode Console manager is not registered. Ensure ConsoleServiceProvider is loaded.');
      }
      result = await manager.run(argv, {
        ...options,
        signal: this.signalManager.signal,
        signalManager: this.signalManager,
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
          ? `${JSON.stringify(result.toJSON())}\n`
          : `[RawNode Console] ${result.message || error?.message || error}\n`;
        process.stderr.write(text);
      }
      return result;
    } finally {
      this.signalManager.close();
      try { await manager?.close?.(); } catch {}
      if (this.shutdown && options.shutdown !== false) {
        try { await this.bootResolver.shutdown({ signal: this.signalManager.signal }); } catch {}
      }
    }
  }
}

function resolve(app, key) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; }
  catch { return null; }
}

export default ConsoleLauncher;

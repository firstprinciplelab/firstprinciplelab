'use strict';

import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();
let installed = false;
let originalExit = null;

function install() {
  if (installed) return;
  installed = true;
  originalExit = process.exit.bind(process);
  process.exit = function rawNodeConsoleExit(code = process.exitCode || 0) {
    const active = storage.getStore();
    if (active?.guarded) throw new ProcessExitSignal(code);
    return originalExit(code);
  };
}

export class ProcessExitSignal extends Error {
  constructor(code = 0) {
    const normalized = Number.isInteger(Number(code)) ? Number(code) : 0;
    super(`Command requested process exit with code ${normalized}.`);
    this.name = 'ProcessExitSignal';
    this.code = 'CONSOLE_PROCESS_EXIT_REQUESTED';
    this.exitCode = normalized;
  }
}

export class ProcessExitGuard {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
  }

  start() { install(); return this; }
  stop() { return this; }

  async run(callback) {
    if (!this.enabled) return await callback();
    install();
    return await storage.run({ guarded: true }, callback);
  }
}

export function processExitGuardInstalled() { return installed; }

export function runOutsideProcessExitGuard(callback) {
  if (typeof callback !== 'function') throw new TypeError('runOutsideProcessExitGuard() requires a callback.');
  install();
  return storage.run(null, callback);
}
export default ProcessExitGuard;

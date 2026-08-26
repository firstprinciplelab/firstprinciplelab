'use strict';

import { Kernel } from '../Kernel.js';

/**
 * Embeddable runner facade. It delegates to the same Kernel used by `node raw`,
 * ensuring programmatic and terminal invocations have identical semantics.
 */
export class CommandRunner {
  constructor(options = {}) {
    this.app = options.app || null;
    this.kernel = options.kernel || new Kernel(this.app, options);
  }

  async run(name, args = [], options = {}) {
    const values = Array.isArray(args) ? args.map(String) : [String(args)];
    return await this.kernel.handle(
      [process.execPath, 'raw', String(name), ...values],
      { ...options, embedded: true, setProcessExitCode: options.setProcessExitCode ?? false },
    );
  }

  async close() { await this.kernel.close?.(); }
}

export default CommandRunner;

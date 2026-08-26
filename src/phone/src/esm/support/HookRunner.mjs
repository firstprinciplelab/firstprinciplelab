
'use strict';

export class HookRunner {
  constructor(options = {}) {
    this.errorPolicy = options.errorPolicy || 'isolate';
    this.logger = options.logger || null;
    this.metrics = options.metrics || null;
  }

  async run(name, hook, ...args) {
    if (typeof hook !== 'function') return undefined;
    try {
      return await hook(...args);
    } catch (error) {
      this.metrics?.increment?.('hook_failures_total', 1, { hook: name });
      this.logger?.error?.('Phone hook failed', { hook: name, error });
      if (this.errorPolicy === 'propagate') throw error;
      return undefined;
    }
  }
}

export default HookRunner;

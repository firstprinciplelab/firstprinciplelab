'use strict';

import { HelperExposureDeniedError } from '../errors/HelperError.js';

/** Opt-in global bridge. Disabled by every built-in production profile. */
export class GlobalHelperBridge {
  constructor(runtime, options = {}) {
    if (!runtime) throw new TypeError('GlobalHelperBridge requires a HelperRuntime.');
    this.runtime = runtime;
    this.target = options.target || globalThis;
    this.names = new Set((options.names || []).map(String));
    this.prefix = String(options.prefix || '');
    this.preserveExisting = options.preserveExisting !== false;
    this.installed = new Map();
  }

  install(options = {}) {
    if (this.installed.size) this.uninstall();
    if (this.runtime.profile.globalInjection !== true && options.force !== true) {
      throw new HelperExposureDeniedError('*', 'global', {
        code: 'HELPER_GLOBAL_INJECTION_DISABLED',
      });
    }
    for (const name of this.names) {
      const definition = this.runtime.definition(name);
      const publicName = `${this.prefix}${name}`;
      const previous = Object.getOwnPropertyDescriptor(this.target, publicName);
      if (previous && this.preserveExisting) continue;
      const callback = definition.async
        ? (...args) => this.runtime.invokeAsync(name, ...args)
        : (...args) => this.runtime.invoke(name, ...args);
      Object.defineProperty(this.target, publicName, {
        configurable: true,
        enumerable: false,
        writable: false,
        value: callback,
      });
      this.installed.set(publicName, previous);
    }
    return Object.freeze([...this.installed.keys()]);
  }

  uninstall() {
    for (const [name, previous] of [...this.installed].reverse()) {
      try {
        if (previous) Object.defineProperty(this.target, name, previous);
        else delete this.target[name];
      } catch {}
    }
    const count = this.installed.size;
    this.installed.clear();
    return count;
  }
}

export default GlobalHelperBridge;

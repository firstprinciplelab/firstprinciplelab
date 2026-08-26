'use strict';

import { HelperExposureDeniedError } from '../errors/HelperError.js';

/**
 * Additively exposes approved helpers to RawNode View.
 *
 * Existing View helpers always win by default. Uninstall restores the exact
 * descriptors that existed before installation, making provider rollback safe.
 */
export class ViewHelperBridge {
  constructor(runtime, options = {}) {
    if (!runtime) throw new TypeError('ViewHelperBridge requires a HelperRuntime.');
    this.runtime = runtime;
    this.options = Object.freeze({
      preserveExisting: options.preserveExisting !== false,
      includeAliases: options.includeAliases === true,
      exposeRuntime: options.exposeRuntime === true,
      names: Array.isArray(options.names) ? new Set(options.names.map(String)) : null,
      deny: new Set((options.deny || ['env', 'resolve', 'optionalResolve', 'bound', 'context', 'request', 'response', 'connection', 'message', 'job', 'signal', 'deadline', 'redact', 'safeJson']).map(String)),
    });
    this.view = null;
    this.installed = new Map();
    this.skipped = [];
  }

  install(view, options = {}) {
    if (!view || (!view.helpers && typeof view.helper !== 'function')) {
      throw new TypeError('ViewHelperBridge.install() requires a RawNode View-compatible instance.');
    }
    // Reinstallation must first restore the original descriptors. Otherwise a
    // second install on the same View would record our own wrapper as the
    // rollback baseline and make teardown lossy.
    if (this.view) this.uninstall();
    this.view = view;
    const target = view.helpers || Object.create(null);
    const definitions = this.runtime.exposed('view', { view, ...options });

    for (const definition of definitions) {
      if (this.options.names && !this.options.names.has(definition.name)) continue;
      if (this.options.deny.has(definition.name)) continue;
      this._installName(target, definition.name, definition, options);
      if (this.options.includeAliases) {
        for (const alias of this.runtime.aliasesFor(definition.name)) {
          this._installName(target, alias, definition, options);
        }
      }
    }

    if (this.options.exposeRuntime) {
      this._installValue(target, '$helpers', this.runtime.bind(options.context || null), options);
    }

    return Object.freeze({
      installed: Object.freeze([...this.installed.keys()]),
      skipped: Object.freeze([...this.skipped]),
      exposed: definitions.length,
    });
  }

  _installName(target, name, definition, options) {
    const existing = Object.getOwnPropertyDescriptor(target, name);
    if (existing && (options.preserveExisting ?? this.options.preserveExisting)) {
      this.skipped.push(Object.freeze({ name, reason: 'existing-view-helper' }));
      return false;
    }
    const callback = definition.async
      ? (...args) => this.runtime.invokeAsync(definition.name, ...args)
      : (...args) => this.runtime.invoke(definition.name, ...args);
    return this._installDescriptor(target, name, {
      configurable: true,
      enumerable: true,
      writable: false,
      value: callback,
    }, existing);
  }

  _installValue(target, name, value, options) {
    const existing = Object.getOwnPropertyDescriptor(target, name);
    if (existing && (options.preserveExisting ?? this.options.preserveExisting)) {
      this.skipped.push(Object.freeze({ name, reason: 'existing-view-helper' }));
      return false;
    }
    return this._installDescriptor(target, name, {
      configurable: true,
      enumerable: true,
      writable: false,
      value,
    }, existing);
  }

  _installDescriptor(target, name, descriptor, previous = undefined) {
    if (!Object.isExtensible(target) && !Object.hasOwn(target, name)) {
      throw new HelperExposureDeniedError(name, 'view', {
        code: 'HELPER_VIEW_TARGET_NOT_EXTENSIBLE',
      });
    }
    Object.defineProperty(target, name, descriptor);
    this.installed.set(name, { target, previous });
    return true;
  }

  uninstall() {
    for (const [name, record] of [...this.installed].reverse()) {
      try {
        if (record.previous) Object.defineProperty(record.target, name, record.previous);
        else delete record.target[name];
      } catch {}
    }
    const count = this.installed.size;
    this.installed.clear();
    this.skipped.length = 0;
    this.view = null;
    return count;
  }

  snapshot() {
    return Object.freeze({
      installed: Object.freeze([...this.installed.keys()]),
      skipped: Object.freeze([...this.skipped]),
      active: !!this.view,
    });
  }
}

export default ViewHelperBridge;

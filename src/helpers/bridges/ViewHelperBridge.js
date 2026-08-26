'use strict';

import { HelperExposureDeniedError } from '../errors/HelperError.js';

/**
 * Additively exposes approved helpers to RawNode View.
 *
 * RawNode View's helper bag is intentionally callable: `view.helpers({...})`
 * also owns mutable helper properties such as `view.helpers.session`. Domain
 * providers are therefore allowed to replace generic fabric helpers after this
 * bridge installs. Uninstall restores only descriptors still owned by this
 * bridge and never removes a helper that another provider replaced later.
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
    this.lastUninstall = null;
  }

  install(view, options = {}) {
    const target = helperTarget(view);
    if (!view || !target) {
      throw new TypeError('ViewHelperBridge.install() requires a RawNode View-compatible mutable helper bag.');
    }

    // Reinstallation first restores only descriptors that remain bridge-owned.
    // If a domain provider replaced one, uninstall deliberately leaves it alone.
    if (this.view) this.uninstall();
    this.view = view;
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
      // RawNode View helpers are an intentionally mutable extension surface.
      // Later module providers must be able to replace a generic fabric helper.
      writable: true,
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
      writable: true,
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
    this.installed.set(name, {
      target,
      previous,
      installed: Object.getOwnPropertyDescriptor(target, name),
    });
    return true;
  }

  uninstall() {
    const count = this.installed.size;
    let restored = 0;
    let superseded = 0;

    for (const [name, record] of [...this.installed].reverse()) {
      try {
        const current = Object.getOwnPropertyDescriptor(record.target, name);
        if (!sameDescriptor(current, record.installed)) {
          // A later domain provider or application owner replaced the helper.
          // It now owns the descriptor; rollback must not erase its work.
          superseded++;
          continue;
        }
        if (record.previous) Object.defineProperty(record.target, name, record.previous);
        else delete record.target[name];
        restored++;
      } catch {}
    }

    this.lastUninstall = Object.freeze({ installed: count, restored, superseded });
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
      lastUninstall: this.lastUninstall,
    });
  }
}

function helperTarget(view) {
  const value = view?.helpers;
  return value && (typeof value === 'object' || typeof value === 'function')
    ? value
    : null;
}

function sameDescriptor(left, right) {
  if (!left || !right) return false;
  if (left.configurable !== right.configurable || left.enumerable !== right.enumerable) return false;
  const leftData = Object.prototype.hasOwnProperty.call(left, 'value');
  const rightData = Object.prototype.hasOwnProperty.call(right, 'value');
  if (leftData !== rightData) return false;
  if (leftData) return left.writable === right.writable && left.value === right.value;
  return left.get === right.get && left.set === right.set;
}

export default ViewHelperBridge;

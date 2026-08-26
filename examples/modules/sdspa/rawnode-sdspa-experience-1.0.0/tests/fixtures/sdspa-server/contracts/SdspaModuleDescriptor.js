'use strict';

import { deepFreeze, sha256 } from '../core/support.js';
import { SdspaConfigurationError } from '../core/errors.js';

export class SdspaModuleDescriptor {
  constructor(input, defaults = {}) {
    const source = typeof input === 'string' ? { specifier: input } : { ...(input || {}) };
    const specifier = String(source.specifier || source.url || source.module || '').trim();
    if (!specifier) throw new SdspaConfigurationError('SDSPA page module requires a specifier.', { code: 'SDSPA_MODULE_SPECIFIER_REQUIRED' });
    this.id = String(source.id || source.name || specifier).trim();
    this.specifier = specifier;
    this.dependencies = Object.freeze([...(source.dependencies || source.dependsOn || [])].map(String));
    this.scope = String(source.scope || defaults.scope || 'page');
    this.required = source.required !== false;
    this.mount = source.mount === false ? null : String(source.mount || 'mount');
    this.unmount = source.unmount === false ? null : String(source.unmount || 'unmount');
    this.activate = source.activate ? String(source.activate) : null;
    this.deactivate = source.deactivate ? String(source.deactivate) : null;
    this.props = deepFreeze({ ...(source.props || {}) });
    this.metadata = deepFreeze({ ...(source.metadata || {}) });
    this.timeoutMs = Math.max(1, Math.min(120_000, Math.trunc(Number(source.timeoutMs || defaults.timeoutMs) || 15_000)));
    this.fingerprint = String(source.fingerprint || sha256({ specifier, mount: this.mount, unmount: this.unmount, props: this.props }));
    Object.freeze(this);
  }

  toJSON() {
    return {
      id: this.id,
      specifier: this.specifier,
      dependencies: [...this.dependencies],
      scope: this.scope,
      required: this.required,
      mount: this.mount,
      unmount: this.unmount,
      activate: this.activate,
      deactivate: this.deactivate,
      props: { ...this.props },
      metadata: { ...this.metadata },
      timeoutMs: this.timeoutMs,
      fingerprint: this.fingerprint,
    };
  }

  static from(value, defaults = {}) {
    return value instanceof SdspaModuleDescriptor ? value : new SdspaModuleDescriptor(value, defaults);
  }

  static list(values, defaults = {}) {
    const source = values == null ? [] : (Array.isArray(values) ? values : [values]);
    const unique = new Map();
    for (const value of source) {
      const descriptor = SdspaModuleDescriptor.from(value, defaults);
      const current = unique.get(descriptor.id);
      if (current && current.fingerprint !== descriptor.fingerprint) {
        throw new SdspaConfigurationError(`Conflicting SDSPA module descriptor '${descriptor.id}'.`, {
          code: 'SDSPA_MODULE_CONFLICT',
        });
      }
      unique.set(descriptor.id, descriptor);
    }
    return Object.freeze([...unique.values()]);
  }
}

export default SdspaModuleDescriptor;

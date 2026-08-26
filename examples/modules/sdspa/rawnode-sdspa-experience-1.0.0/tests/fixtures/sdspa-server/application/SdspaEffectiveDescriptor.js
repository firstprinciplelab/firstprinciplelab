'use strict';

import {
  deepFreeze,
  fingerprint,
  sanitizeForInspection,
} from './support.js';

export class SdspaEffectiveDescriptor {
  constructor(input = {}) {
    this.application = input.application || null;
    this.shell = input.shell || null;
    this.page = input.page || null;
    this.context = input.context || null;
    // Options intentionally remain shallow-frozen: pageContext contains live
    // request/response references that must never be recursively frozen.
    this.options = Object.freeze({ ...(input.options || {}) });
    this.origins = deepFreeze({ ...(input.origins || {}) });
    this.layers = deepFreeze([...(input.layers || [])]);
    this.fingerprint = fingerprint({
      application: this.application?.id || null,
      shell: this.shell?.id || null,
      page: this.page?.id || null,
      options: this.options,
      origins: this.origins,
    });
    Object.freeze(this);
  }

  origin(path) {
    return this.origins[String(path)] || null;
  }

  explain(path = null) {
    if (path) {
      return deepFreeze({
        path: String(path),
        value: getPath(this.options, path),
        origin: this.origin(path),
      });
    }
    return this.toJSON({ context: true, origins: true });
  }

  toJSON(options = {}) {
    return deepFreeze(sanitizeForInspection({
      application: this.application?.toJSON?.() || this.application,
      shell: this.shell?.toJSON?.() || this.shell,
      page: this.page?.toJSON?.() || this.page,
      context: options.context === true ? this.context?.inspect?.() || null : undefined,
      options: this.options,
      origins: options.origins === false ? undefined : this.origins,
      layers: this.layers,
      fingerprint: this.fingerprint,
    }));
  }
}

function getPath(value, path) {
  let cursor = value;
  for (const segment of String(path || '').split('.').filter(Boolean)) {
    if (cursor == null) return undefined;
    cursor = cursor[segment];
  }
  return cursor;
}

export default SdspaEffectiveDescriptor;

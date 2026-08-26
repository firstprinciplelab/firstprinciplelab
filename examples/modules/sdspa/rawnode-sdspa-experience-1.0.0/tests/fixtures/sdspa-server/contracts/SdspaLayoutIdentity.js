'use strict';

import { deepFreeze, sha256 } from '../core/support.js';

export class SdspaLayoutIdentity {
  constructor(input = {}) {
    const source = typeof input === 'string' ? { key: input } : { ...(input || {}) };
    this.key = source.key === false ? false : String(source.key || source.name || source.layout || 'layouts.app');
    this.target = String(source.target || '#rn-layout');
    this.pageTarget = String(source.pageTarget || source.outlet || '#app');
    this.build = source.build == null ? null : String(source.build);
    this.importMap = source.importMap == null ? null : String(source.importMap);
    this.version = source.version == null ? null : String(source.version);
    this.profile = source.profile == null ? null : String(source.profile);
    this.regions = deepFreeze({ ...(source.regions || {}) });
    this.metadata = deepFreeze({ ...(source.metadata || {}) });
    this.fingerprint = String(source.fingerprint || sha256({
      key: this.key,
      target: this.target,
      pageTarget: this.pageTarget,
      build: this.build,
      importMap: this.importMap,
      version: this.version,
      profile: this.profile,
    }));
    Object.freeze(this);
  }

  compatibleWith(other, options = {}) {
    if (!other) return false;
    const candidate = other instanceof SdspaLayoutIdentity ? other : new SdspaLayoutIdentity(other);
    if (this.key !== candidate.key) return false;
    if (this.target !== candidate.target || this.pageTarget !== candidate.pageTarget) return false;
    if (options.ignoreBuild !== true && this.build && candidate.build && this.build !== candidate.build) return false;
    if (options.ignoreImportMap !== true && this.importMap && candidate.importMap && this.importMap !== candidate.importMap) return false;
    return true;
  }

  toJSON() {
    return {
      key: this.key,
      target: this.target,
      pageTarget: this.pageTarget,
      build: this.build,
      importMap: this.importMap,
      version: this.version,
      profile: this.profile,
      regions: { ...this.regions },
      metadata: { ...this.metadata },
      fingerprint: this.fingerprint,
    };
  }

  static from(value) { return value instanceof SdspaLayoutIdentity ? value : new SdspaLayoutIdentity(value); }
}

export default SdspaLayoutIdentity;

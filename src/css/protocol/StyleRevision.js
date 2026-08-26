'use strict';

import { deepFreeze, normalizeRevision, sha256 } from '../intelligence/support.js';

export class StyleRevision {
  constructor(input = {}) {
    const value = normalizeRevision(input);
    this.application = value.application;
    this.tenant = value.tenant;
    this.buildId = value.buildId;
    this.sequence = value.sequence;
    this.hash = value.hash || sha256({ application: this.application, tenant: this.tenant, buildId: this.buildId, sequence: this.sequence });
    this.createdAt = value.createdAt;
    deepFreeze(this);
  }
  next(hash, options = {}) { return new StyleRevision({ application: options.application ?? this.application, tenant: options.tenant ?? this.tenant, buildId: options.buildId ?? this.buildId, sequence: this.sequence + 1, hash, createdAt: options.createdAt }); }
  matches(other) { const value = other instanceof StyleRevision ? other : new StyleRevision(other); return this.sequence === value.sequence && this.hash === value.hash && this.application === value.application && this.tenant === value.tenant; }
  compare(other) { const value = other instanceof StyleRevision ? other : new StyleRevision(other); if (this.sequence !== value.sequence) return this.sequence - value.sequence; return this.hash.localeCompare(value.hash); }
  toJSON() { return { application: this.application, tenant: this.tenant, buildId: this.buildId, sequence: this.sequence, hash: this.hash, createdAt: this.createdAt }; }
}
export default StyleRevision;

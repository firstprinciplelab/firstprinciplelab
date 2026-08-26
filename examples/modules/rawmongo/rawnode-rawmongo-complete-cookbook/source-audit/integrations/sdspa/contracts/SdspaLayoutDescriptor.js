'use strict';

import { deepFreeze, normalizeList, sha256 } from '../core/support.js';

export class SdspaLayoutDescriptor {
  constructor(input = {}, defaults = {}) {
    const source = input === false
      ? { id: false }
      : typeof input === 'string' ? { id: input } : { ...(input || {}) };
    const id = source.id ?? source.key ?? source.name ?? source.layout ?? defaults.id ?? defaults.key ?? 'layouts.app';
    this.id = id === false ? false : String(id);
    this.key = this.id;
    this.version = source.version == null ? String(defaults.version || '1') : String(source.version);
    this.target = String(source.target || defaults.target || '#rn-layout');
    this.pageTarget = String(source.pageTarget || source.outlet || defaults.pageTarget || defaults.targetPage || '#app');
    this.buildId = source.buildId ?? source.build ?? defaults.buildId ?? defaults.build ?? null;
    this.build = this.buildId == null ? null : String(this.buildId);
    this.importMapBuildId = source.importMapBuildId ?? source.importMap ?? defaults.importMapBuildId ?? null;
    this.importMap = this.importMapBuildId == null ? null : String(this.importMapBuildId);
    this.importMapHash = source.importMapHash ?? defaults.importMapHash ?? null;
    this.compatibilityKey = source.compatibilityKey ?? source.keyCompatibility ?? defaults.compatibilityKey ?? null;
    this.assets = Object.freeze(normalizeList(source.assets || defaults.assets));
    this.regions = deepFreeze({ ...(source.regions || defaults.regions || {}) });
    this.metadata = deepFreeze({ ...(source.metadata || defaults.metadata || {}) });
    this.fingerprint = String(source.fingerprint || sha256({
      id: this.id,
      version: this.version,
      target: this.target,
      pageTarget: this.pageTarget,
      build: this.build,
      importMap: this.importMap,
      importMapHash: this.importMapHash,
      compatibilityKey: this.compatibilityKey,
    }));
    Object.freeze(this);
  }

  compatibleWith(other, options = {}) {
    if (!other) return false;
    const candidate = other instanceof SdspaLayoutDescriptor ? other : new SdspaLayoutDescriptor(other);
    if (this.id !== candidate.id) return false;
    if (this.target !== candidate.target || this.pageTarget !== candidate.pageTarget) return false;
    if (this.compatibilityKey && candidate.compatibilityKey && this.compatibilityKey !== candidate.compatibilityKey) return false;
    if (options.ignoreBuild !== true && this.build && candidate.build && this.build !== candidate.build) return false;
    if (options.ignoreImportMap !== true && this.importMap && candidate.importMap && this.importMap !== candidate.importMap) return false;
    if (options.ignoreImportMapHash !== true && this.importMapHash && candidate.importMapHash && this.importMapHash !== candidate.importMapHash) return false;
    return true;
  }

  toJSON() {
    return {
      id: this.id,
      key: this.key,
      version: this.version,
      target: this.target,
      pageTarget: this.pageTarget,
      outlet: this.pageTarget,
      buildId: this.buildId,
      build: this.build,
      importMapBuildId: this.importMapBuildId,
      importMap: this.importMap,
      importMapHash: this.importMapHash,
      compatibilityKey: this.compatibilityKey,
      assets: [...this.assets],
      regions: { ...this.regions },
      metadata: { ...this.metadata },
      fingerprint: this.fingerprint,
    };
  }

  static from(value, defaults = {}) { return value instanceof SdspaLayoutDescriptor ? value : new SdspaLayoutDescriptor(value, defaults); }
}

export default SdspaLayoutDescriptor;

'use strict';

import {
  declaredValue,
  deepFreeze,
  fingerprint,
  normalizeIdentity,
  serializeFunction,
  staticValue,
  strings,
} from './support.js';

export class SdspaShellDefinition {
  static kind = 'layout';

  constructor(source = {}, Target = null) {
    Target = Target || this.constructor;
    const identity = normalizeIdentity(source, Target, 'layout');
    const declared = Object.create(null);
    const read = (key, fallback) => {
      const entry = declaredValue(source, Target, key);
      if (entry.declared) declared[key] = entry.value;
      return entry.declared ? entry.value : fallback;
    };

    this.id = identity.id;
    this.name = identity.name;
    this.version = identity.version;
    this.kind = 'layout';
    this.description = String(read('description', '') || '');
    this.tags = deepFreeze(strings(read('tags', [])));
    this.enabled = read('enabled', true) !== false;
    this.view = String(read('view', `layouts.sdspa.${this.id}`));
    this.target = String(read('target', '#rn-layout'));
    this.pageTarget = String(read('pageTarget', '#app'));
    this.compatibilityKey = read('compatibilityKey', read('key', null));
    this.buildId = read('buildId', null);
    this.importMapBuildId = read('importMapBuildId', null);
    this.importMapHash = read('importMapHash', null);
    this.assets = deepFreeze(strings(read('assets', [])));
    this.modules = deepFreeze(arrayOf(read('modules', [])));
    this.regions = deepFreeze(arrayOf(read('regions', [])));
    this.defaults = deepFreeze({ ...(read('defaults', {}) || {}) });
    this.layoutData = read('layoutData', read('data', null));
    this.data = this.layoutData;
    this.menu = read('menu', null);
    this.security = deepFreeze({
      sameOrigin: true,
      allowInlineScripts: false,
      ...(read('security', {}) || {}),
    });
    this.metadata = deepFreeze({
      ...(staticValue(Target, 'metadata', {}) || {}),
      ...(source.metadata || source.meta || {}),
    });
    this.declared = deepFreeze({ ...declared });
    this.fingerprint = fingerprint(this.toJSON({ fingerprint: false }));
    Object.freeze(this);
  }

  toJSON(options = {}) {
    const value = {
      id: this.id,
      name: this.name,
      version: this.version,
      kind: this.kind,
      description: this.description,
      tags: this.tags,
      enabled: this.enabled,
      view: this.view,
      target: this.target,
      pageTarget: this.pageTarget,
      compatibilityKey: this.compatibilityKey,
      buildId: this.buildId,
      importMapBuildId: this.importMapBuildId,
      importMapHash: this.importMapHash,
      assets: this.assets,
      modules: this.modules,
      regions: this.regions,
      defaults: this.defaults,
      layoutData: serializeFunction(this.layoutData),
      data: serializeFunction(this.data),
      menu: serializeFunction(this.menu),
      security: this.security,
      metadata: this.metadata,
    };
    if (options.declared === true) value.declared = this.declared;
    if (options.fingerprint !== false) value.fingerprint = this.fingerprint;
    return value;
  }

  toManifest() {
    const value = {
      id: this.id,
      name: this.name,
      version: this.version,
      kind: this.kind,
      ...this.declared,
    };
    if (this.view !== undefined && this.view !== null) value.view = this.view;
    if (this.target !== undefined && this.target !== null) value.target = this.target;
    if (this.pageTarget !== undefined && this.pageTarget !== null) value.pageTarget = this.pageTarget;
    if (this.compatibilityKey !== undefined && this.compatibilityKey !== null) value.compatibilityKey = this.compatibilityKey;
    if (this.buildId !== undefined && this.buildId !== null) value.buildId = this.buildId;
    if (this.importMapBuildId !== undefined && this.importMapBuildId !== null) value.importMapBuildId = this.importMapBuildId;
    if (this.importMapHash !== undefined && this.importMapHash !== null) value.importMapHash = this.importMapHash;
    return value;
  }

  static from(value) {
    if (value instanceof this) return value;
    if (typeof value === 'function') return new this({}, value);
    return new this(value || {}, value?.constructor);
  }
}

export const SdspaLayoutDefinition = SdspaShellDefinition;

function arrayOf(value) {
  return value == null ? [] : Array.isArray(value) ? value.slice() : [value];
}

export default SdspaShellDefinition;

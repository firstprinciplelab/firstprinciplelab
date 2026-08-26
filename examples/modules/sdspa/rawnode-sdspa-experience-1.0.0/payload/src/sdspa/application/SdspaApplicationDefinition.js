'use strict';

import {
  declaredValue,
  deepFreeze,
  fingerprint,
  normalizeBasePath,
  normalizeIdentity,
  serializeFunction,
  staticValue,
  strings,
} from './support.js';

export class SdspaApplicationDefinition {
  static kind = 'application';

  constructor(source = {}, Target = null) {
    Target = Target || this.constructor;
    const identity = normalizeIdentity(source, Target, 'application');
    const declared = Object.create(null);
    const read = (key, fallback) => {
      const entry = declaredValue(source, Target, key);
      if (entry.declared) declared[key] = entry.value;
      return entry.declared ? entry.value : fallback;
    };

    this.id = identity.id;
    this.name = identity.name;
    this.version = identity.version;
    this.kind = 'application';
    this.description = String(read('description', '') || '');
    this.tags = deepFreeze(strings(read('tags', [])));
    this.enabled = read('enabled', true) !== false;
    this.basePath = normalizeBasePath(read('basePath', '/'));
    this.preset = String(read('preset', 'blank'));
    this.namespace = String(read('namespace', this.id)).replace(/^\.+|\.+$/g, '');
    this.viewRoot = String(read('viewRoot', 'sdspa.pages')).replace(/\.+$/g, '');
    this.routeNamePrefix = String(read('routeNamePrefix', this.id)).replace(/\.+$/g, '');
    this.shell = read('shell', read('layout', null));
    this.pages = deepFreeze(strings(read('pages', [])));
    this.layouts = deepFreeze(strings(read('layouts', this.shell ? [String(this.shell)] : [])));
    this.regions = deepFreeze(strings(read('regions', [])));
    this.modules = deepFreeze(strings(read('modules', [])));
    this.integrations = deepFreeze(strings(read('integrations', [])));
    this.middleware = deepFreeze(strings(read('middleware', [])));
    this.defaults = deepFreeze({ ...(read('defaults', {}) || {}) });
    this.data = read('data', null);
    this.layoutData = read('layoutData', null);
    this.menu = read('menu', null);
    this.authorize = read('authorize', null);
    this.discovery = deepFreeze({
      enabled: true,
      autoRoutes: true,
      ...(read('discovery', {}) || {}),
    });
    this.security = deepFreeze({
      sameOrigin: true,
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
      basePath: this.basePath,
      preset: this.preset,
      namespace: this.namespace,
      viewRoot: this.viewRoot,
      routeNamePrefix: this.routeNamePrefix,
      shell: this.shell,
      pages: this.pages,
      layouts: this.layouts,
      regions: this.regions,
      modules: this.modules,
      integrations: this.integrations,
      middleware: this.middleware,
      defaults: this.defaults,
      data: serializeFunction(this.data),
      layoutData: serializeFunction(this.layoutData),
      menu: serializeFunction(this.menu),
      authorize: serializeFunction(this.authorize),
      discovery: this.discovery,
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
    if (this.basePath !== undefined && this.basePath !== null) value.basePath = this.basePath;
    if (this.namespace !== undefined && this.namespace !== null) value.namespace = this.namespace;
    if (this.viewRoot !== undefined && this.viewRoot !== null) value.viewRoot = this.viewRoot;
    if (this.routeNamePrefix !== undefined && this.routeNamePrefix !== null) value.routeNamePrefix = this.routeNamePrefix;
    if (this.shell !== undefined && this.shell !== null) value.shell = this.shell;
    return value;
  }

  static from(value) {
    if (value instanceof this) return value;
    if (typeof value === 'function') return new this({}, value);
    return new this(value || {}, value?.constructor);
  }
}

export default SdspaApplicationDefinition;

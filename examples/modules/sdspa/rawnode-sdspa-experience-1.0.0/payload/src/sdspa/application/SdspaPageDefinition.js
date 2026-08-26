'use strict';

import {
  declaredValue,
  deepFreeze,
  fingerprint,
  normalizeIdentity,
  normalizeRoutePath,
  serializeFunction,
  staticValue,
  strings,
} from './support.js';

export class SdspaPageDefinition {
  static kind = 'page';

  constructor(source = {}, Target = null) {
    Target = Target || this.constructor;
    const identity = normalizeIdentity(source, Target, 'page');
    const declared = Object.create(null);
    const read = (key, fallback) => {
      const entry = declaredValue(source, Target, key);
      if (entry.declared) declared[key] = entry.value;
      return entry.declared ? entry.value : fallback;
    };

    this.id = identity.id;
    this.name = identity.name;
    this.version = identity.version;
    this.kind = 'page';
    this.description = String(read('description', '') || '');
    this.tags = deepFreeze(strings(read('tags', [])));
    this.enabled = read('enabled', true) !== false;
    this.application = read('application', null);
    this.path = normalizeRoutePath(read('path', `/${this.id}`));
    this.methods = deepFreeze(strings(read('methods', ['GET'])).map((entry) => entry.toUpperCase()));
    this.routeName = read('routeName', null);
    this.view = read('view', `sdspa.pages.${this.id}`);
    this.layout = read('layout', 'layouts.sdspa.app');
    this.shell = read('shell', null);
    this.target = String(read('target', '#app'));
    this.layoutTarget = String(read('layoutTarget', '#rn-layout'));
    this.layoutVersion = read('layoutVersion', null);
    this.layoutKey = read('layoutKey', read('layoutCompatibilityKey', null));
    this.buildId = read('buildId', null);
    this.middleware = deepFreeze(strings(read('middleware', [])));
    this.assets = deepFreeze(arrayOf(read('assets', [])));
    this.modules = deepFreeze(arrayOf(read('modules', read('pageModules', []))));
    this.regions = deepFreeze(arrayOf(read('regions', [])));
    this.variables = deepFreeze({ ...(read('variables', {}) || {}) });
    this.cache = deepFreeze({ ...(read('cache', {}) || {}) });
    this.prefetch = deepFreeze({ ...(read('prefetch', {}) || {}) });
    this.hydration = deepFreeze({ ...(read('hydration', {}) || {}) });
    this.transition = normalizeTransition(read('transition', {}));
    this.focus = deepFreeze({ ...(read('focus', {}) || {}) });
    this.scroll = deepFreeze({ ...(read('scroll', {}) || {}) });
    this.security = deepFreeze({
      sameOrigin: true,
      allowInlineScripts: false,
      allowedModulePrefixes: ['#', '/assets/js/'],
      ...(read('security', {}) || {}),
    });
    this.morph = read('morph', true);
    this.preserveScroll = read('preserveScroll', true);
    this.titleStrategy = String(read('titleStrategy', 'server'));
    this.shellMode = String(read('shellMode', 'preserve'));
    this.data = read('data', null);
    this.layoutData = read('layoutData', null);
    this.props = read('props', null);
    this.authorize = read('authorize', null);
    this.title = read('title', null);
    this.head = read('head', null);
    this.status = read('status', 200);
    this.autoRoute = read('autoRoute', true) !== false;
    this.metadata = deepFreeze({
      ...(staticValue(Target, 'metadata', {}) || {}),
      ...(source.metadata || source.meta || {}),
    });
    this.source = Target && Target !== SdspaPageDefinition ? Target : null;
    this.declared = deepFreeze({ ...declared });
    this.fingerprint = fingerprint(this.toJSON({ fingerprint: false }));
    Object.freeze(this);
  }

  async resolveData(context = {}) {
    return typeof this.data === 'function' ? await this.data(context) : (this.data || {});
  }

  async resolveLayoutData(context = {}) {
    return typeof this.layoutData === 'function' ? await this.layoutData(context) : (this.layoutData || {});
  }

  async resolveTitle(context = {}) {
    return typeof this.title === 'function' ? await this.title(context) : this.title;
  }

  async resolveHead(context = {}) {
    return typeof this.head === 'function' ? await this.head(context) : (this.head || {});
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
      application: this.application,
      path: this.path,
      methods: this.methods,
      routeName: this.routeName,
      view: this.view,
      layout: this.layout,
      shell: this.shell,
      target: this.target,
      layoutTarget: this.layoutTarget,
      layoutVersion: this.layoutVersion,
      layoutKey: this.layoutKey,
      buildId: this.buildId,
      middleware: this.middleware,
      assets: this.assets,
      modules: this.modules,
      regions: this.regions,
      variables: this.variables,
      cache: this.cache,
      prefetch: this.prefetch,
      hydration: this.hydration,
      transition: this.transition,
      focus: this.focus,
      scroll: this.scroll,
      security: this.security,
      morph: this.morph,
      preserveScroll: this.preserveScroll,
      titleStrategy: this.titleStrategy,
      shellMode: this.shellMode,
      data: serializeFunction(this.data),
      layoutData: serializeFunction(this.layoutData),
      props: serializeFunction(this.props),
      authorize: serializeFunction(this.authorize),
      title: serializeFunction(this.title),
      head: serializeFunction(this.head),
      status: this.status,
      autoRoute: this.autoRoute,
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
    if (this.application !== undefined && this.application !== null) value.application = this.application;
    if (this.path !== undefined && this.path !== null) value.path = this.path;
    if (this.routeName !== undefined && this.routeName !== null) value.routeName = this.routeName;
    if (this.view !== undefined && this.view !== null) value.view = this.view;
    return value;
  }

  static from(value) {
    if (value instanceof this) return value;
    if (typeof value === 'function') return new this({}, value);
    return new this(value || {}, value?.constructor);
  }
}

function arrayOf(value) {
  return value == null ? [] : Array.isArray(value) ? value.slice() : [value];
}

function normalizeTransition(value) {
  if (typeof value === 'string') return deepFreeze({ name: value });
  return deepFreeze({ ...(value || {}) });
}

export default SdspaPageDefinition;

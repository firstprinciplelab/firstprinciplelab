'use strict';

import { SdspaAssetDescriptor } from '../contracts/SdspaAssetDescriptor.js';
import { SdspaModuleDescriptor } from '../contracts/SdspaModuleDescriptor.js';
import { SdspaConfigurationError } from '../core/errors.js';
import { deepFreeze, normalizeList, sha256 } from '../core/support.js';
import { normalizeSdspaViewFormat } from '../core/SdspaViewFormat.js';

/**
 * Bounded, deterministic registry for SDSPA routes, layouts, assets and page
 * modules. Route registration is idempotent when the normalized descriptor is
 * unchanged and fails closed on conflicting definitions unless replace=true.
 */
export class SdspaManifest {
  constructor(options = {}) {
    this.options = Object.freeze({
      strict: options.strict === true,
      maxRoutes: Math.max(1, Number(options.maxRoutes) || 10_000),
      maxAssets: Math.max(1, Number(options.maxAssets) || 10_000),
    });
    this.assets = new Map();
    this.modules = new Map();
    this.layouts = new Map();
    this.pages = new Map();
    this.version = 0;
    this.updatedAt = null;
  }

  register(route = {}, options = {}) {
    const key = String(route.path || route.route || route.url || route.name || '').trim();
    if (!key) throw new SdspaConfigurationError('SDSPA route path is required.', { code: 'SDSPA_ROUTE_PATH_REQUIRED' });
    if (!this.pages.has(key) && this.pages.size >= this.options.maxRoutes) {
      throw new SdspaConfigurationError(`SDSPA route manifest exceeds ${this.options.maxRoutes} entries (maximum).`, { code: 'SDSPA_ROUTE_LIMIT' });
    }

    const value = deepFreeze({
      name: route.name || key,
      path: key,
      method: String(route.method || 'GET').toUpperCase(),
      component: route.component || route.componentName || null,
      renderer: route.renderer || null,
      view: route.view || null,
      format: route.format || route.viewFormat
        ? normalizeSdspaViewFormat(route.format || route.viewFormat, {
            allowAuto: false,
            fallback: null,
            field: 'format',
          })
        : null,
      layout: route.layout === false ? false : (route.layout || null),
      layoutVersion: route.layoutVersion || null,
      target: route.target || '#app',
      layoutTarget: route.layoutTarget || '#rn-layout',
      assets: Object.freeze(array(route.assets).map(serialize)),
      modules: Object.freeze(array(route.modules || route.pageModules).map(serialize)),
      regions: Object.freeze(array(route.regions).map((entry) => entry && typeof entry === 'object' ? deepFreeze({ ...entry }) : entry)),
      middleware: Object.freeze(normalizeList(route.middleware)),
      cache: clone(route.cache || null),
      prefetch: clone(route.prefetch || null),
      hydration: clone(route.hydration || null),
      metadata: deepFreeze({ ...(route.metadata || route.meta || {}) }),
    });

    const current = this.pages.get(key);
    if (current && options.replace !== true && sha256(current) !== sha256(value)) {
      throw new SdspaConfigurationError(`Conflicting SDSPA route '${key}'.`, { code: 'SDSPA_ROUTE_CONFLICT' });
    }
    if (!current || sha256(current) !== sha256(value)) {
      this.pages.set(key, value);
      this._touch();
    }
    return value;
  }

  registerPage(name, descriptor = {}, options = {}) {
    const key = String(name || descriptor.name || descriptor.route || descriptor.url || '').trim();
    if (!key) throw new SdspaConfigurationError('SDSPA page name is required.', { code: 'SDSPA_PAGE_NAME_REQUIRED' });
    return this.register({ ...descriptor, name: descriptor.name || key, path: descriptor.path || descriptor.route || key }, options);
  }

  registerLayout(name, descriptor = {}, options = {}) {
    const key = String(name || descriptor.key || descriptor.name || '').trim();
    if (!key) throw new SdspaConfigurationError('SDSPA layout name is required.', { code: 'SDSPA_LAYOUT_NAME_REQUIRED' });
    const value = deepFreeze({
      key,
      ...descriptor,
      assets: Object.freeze(normalizeList(descriptor.assets)),
      modules: Object.freeze(normalizeList(descriptor.modules)),
    });
    this._set(this.layouts, key, value, 'layout', options);
    return value;
  }

  registerAsset(name, descriptor = null, defaults = {}, options = {}) {
    const value = descriptor == null
      ? name
      : { ...(typeof descriptor === 'string' ? { url: descriptor } : descriptor), id: descriptor?.id || name };
    const asset = SdspaAssetDescriptor.from(value, defaults);
    this._boundedSet(this.assets, asset.id, asset, 'asset', this.options.maxAssets, options);
    return asset;
  }

  registerAssets(values, defaults = {}, options = {}) {
    const output = [];
    if (Array.isArray(values)) {
      for (const entry of values) output.push(this.registerAsset(typeof entry === 'string' ? entry : entry.id || entry.name || entry.url, entry, defaults, options));
    } else {
      for (const [name, descriptor] of Object.entries(values || {})) output.push(this.registerAsset(name, descriptor, defaults, options));
    }
    return Object.freeze(output);
  }

  registerModule(name, descriptor = null, defaults = {}, options = {}) {
    const value = descriptor == null
      ? name
      : { ...(typeof descriptor === 'string' ? { specifier: descriptor } : descriptor), id: descriptor?.id || name };
    const module = SdspaModuleDescriptor.from(value, defaults);
    this._boundedSet(this.modules, module.id, module, 'module', this.options.maxAssets, options);
    return module;
  }

  registerModules(values, defaults = {}, options = {}) {
    const output = [];
    if (Array.isArray(values)) {
      for (const entry of values) output.push(this.registerModule(typeof entry === 'string' ? entry : entry.id || entry.name || entry.specifier, entry, defaults, options));
    } else {
      for (const [name, descriptor] of Object.entries(values || {})) output.push(this.registerModule(name, descriptor, defaults, options));
    }
    return Object.freeze(output);
  }

  has(name) { return this.pages.has(String(name || '')); }
  get(name) { return this.pages.get(String(name || '')) || null; }
  list() { return Object.freeze([...this.pages.values()].sort((left, right) => String(left.path || left.name).localeCompare(String(right.path || right.name)))); }
  unregister(name) {
    const removed = this.pages.delete(String(name));
    if (removed) this._touch();
    return removed;
  }

  resolveAssets(references = [], inline = [], options = {}) {
    const requested = [];
    for (const reference of normalizeList(references)) {
      const asset = this.assets.get(reference);
      if (!asset) {
        if (this.options.strict && options.strict !== false) throw new SdspaConfigurationError(`Unknown SDSPA asset '${reference}'.`, { code: 'SDSPA_ASSET_UNKNOWN' });
        continue;
      }
      requested.push(asset);
    }
    requested.push(...SdspaAssetDescriptor.list(inline, options.defaults));
    return topological(uniqueById(requested), (entry) => entry.dependencies, (id) => this.assets.get(id), 'asset');
  }

  resolveModules(references = [], inline = [], options = {}) {
    const requested = [];
    for (const reference of normalizeList(references)) {
      const module = this.modules.get(reference);
      if (!module) {
        if (this.options.strict && options.strict !== false) throw new SdspaConfigurationError(`Unknown SDSPA module '${reference}'.`, { code: 'SDSPA_MODULE_UNKNOWN' });
        requested.push(SdspaModuleDescriptor.from(reference));
        continue;
      }
      requested.push(module);
    }
    requested.push(...SdspaModuleDescriptor.list(inline, options.defaults));
    return topological(uniqueById(requested), (entry) => entry.dependencies, (id) => this.modules.get(id), 'module');
  }

  compose(input = {}) {
    const layout = input.layout === false ? null : this.layouts.get(input.layout?.key || input.layout || '') || null;
    const page = this.pages.get(input.page || input.name || input.routeName || input.route || '') || null;
    const assetReferences = [
      ...(layout?.assets || []),
      ...(page?.assets || []).filter((entry) => typeof entry === 'string'),
      ...array(input.assets).filter((entry) => typeof entry === 'string'),
    ];
    const moduleReferences = [
      ...(layout?.modules || []),
      ...(page?.modules || []).filter((entry) => typeof entry === 'string'),
      ...array(input.modules || input.pageModules).filter((entry) => typeof entry === 'string'),
    ];
    const inlineAssets = [
      ...(page?.assets || []).filter((entry) => typeof entry !== 'string'),
      ...array(input.assets).filter((entry) => typeof entry !== 'string'),
    ];
    const inlineModules = [
      ...(page?.modules || []).filter((entry) => typeof entry !== 'string'),
      ...array(input.modules || input.pageModules).filter((entry) => typeof entry !== 'string'),
    ];
    return Object.freeze({
      layout,
      page,
      assets: this.resolveAssets(assetReferences, inlineAssets, { strict: input.strict }),
      modules: this.resolveModules(moduleReferences, inlineModules, { strict: input.strict }),
    });
  }

  snapshot() {
    const data = {
      version: this.version,
      updatedAt: this.updatedAt,
      count: this.pages.size,
      limits: { maxRoutes: this.options.maxRoutes, maxAssets: this.options.maxAssets },
      assets: Object.fromEntries([...this.assets].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => [key, value.toJSON()])),
      modules: Object.fromEntries([...this.modules].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => [key, value.toJSON()])),
      layouts: Object.fromEntries([...this.layouts].sort(([a], [b]) => a.localeCompare(b))),
      pages: Object.fromEntries([...this.pages].sort(([a], [b]) => a.localeCompare(b))),
    };
    return deepFreeze({ ...data, fingerprint: sha256(data) });
  }

  _boundedSet(map, key, value, kind, maximum, options = {}) {
    if (!map.has(key) && map.size >= maximum) {
      throw new SdspaConfigurationError(`SDSPA ${kind} registry exceeds ${maximum} entries.`, { code: `SDSPA_${kind.toUpperCase()}_LIMIT` });
    }
    this._set(map, key, value, kind, options);
  }

  _set(map, key, value, kind, options = {}) {
    const current = map.get(key);
    const currentFingerprint = current?.fingerprint || sha256(current || null);
    const nextFingerprint = value?.fingerprint || sha256(value);
    if (current && currentFingerprint !== nextFingerprint && options.replace !== true) {
      throw new SdspaConfigurationError(`Conflicting SDSPA ${kind} '${key}'.`, { code: `SDSPA_${kind.toUpperCase()}_CONFLICT` });
    }
    if (!current || currentFingerprint !== nextFingerprint) {
      map.set(key, value);
      this._touch();
    }
  }

  _touch() {
    this.version++;
    this.updatedAt = new Date().toISOString();
  }
}

function array(value) { return value == null ? [] : (Array.isArray(value) ? value : [value]); }
function serialize(value) { return typeof value?.toJSON === 'function' ? value.toJSON() : clone(value); }
function clone(value) {
  if (value == null || typeof value !== 'object') return value;
  try { return structuredClone(value); } catch { return JSON.parse(JSON.stringify(value)); }
}
function uniqueById(values) { const output = new Map(); for (const value of values) output.set(value.id, value); return [...output.values()]; }
function topological(roots, dependencies, lookup, kind) {
  const output = [];
  const permanent = new Set();
  const temporary = new Set();
  const visit = (entry) => {
    if (permanent.has(entry.id)) return;
    if (temporary.has(entry.id)) throw new SdspaConfigurationError(`Circular SDSPA ${kind} dependency at '${entry.id}'.`, { code: `SDSPA_${kind.toUpperCase()}_DEPENDENCY_CYCLE` });
    temporary.add(entry.id);
    for (const dependency of dependencies(entry) || []) {
      const candidate = lookup(dependency) || roots.find((value) => value.id === dependency);
      if (!candidate) throw new SdspaConfigurationError(`Missing SDSPA ${kind} dependency '${dependency}' for '${entry.id}'.`, { code: `SDSPA_${kind.toUpperCase()}_DEPENDENCY_MISSING` });
      visit(candidate);
    }
    temporary.delete(entry.id);
    permanent.add(entry.id);
    output.push(entry);
  };
  for (const root of roots) visit(root);
  return Object.freeze(output);
}

export default SdspaManifest;

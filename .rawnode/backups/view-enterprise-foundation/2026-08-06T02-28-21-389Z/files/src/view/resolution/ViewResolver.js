'use strict';

// src/view/resolution/ViewResolver.js

import { access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { extname, isAbsolute, resolve, sep } from 'node:path';

const DEFAULT_EXT = '.rnv';

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeRoot(root) {
  return resolve(String(root || process.cwd()));
}

function normalizeViewName(viewName) {
  let value = String(viewName ?? '').trim();
  if (!value) return '';
  value = value.replace(/\\/g, '/');

  if (isAbsolute(value)) {
    const ext = extname(value);
    return ext && ext.toLowerCase() === DEFAULT_EXT ? value : `${value}${DEFAULT_EXT}`;
  }

  const ext = extname(value);
  const hasExt = ext && ext.toLowerCase() === DEFAULT_EXT;
  let base = hasExt ? value.slice(0, -ext.length) : value;

  if (!base.includes('/')) base = base.replace(/\./g, '/');
  base = base.replace(/\/{2,}/g, '/').replace(/^\/+/, '');

  return `${base}${hasExt ? ext : DEFAULT_EXT}`;
}

async function exists(filePath) {
  try {
    await access(filePath, constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

function assertInsideRoot(full, root, label = 'view') {
  const resolvedRoot = normalizeRoot(root);
  const resolved = resolve(String(full));
  if (resolved !== resolvedRoot && !resolved.startsWith(resolvedRoot + sep)) {
    throw new Error(`[rawnode-view] Refusing to resolve ${label} outside root. resolved="${resolved}" root="${resolvedRoot}"`);
  }
  return resolved;
}

function normalizeMap(input) {
  const out = new Map();
  if (!input) return out;

  if (input instanceof Map) {
    for (const [key, value] of input) out.set(String(key), normalizeRoot(value));
    return out;
  }

  if (isPlainObject(input)) {
    for (const [key, value] of Object.entries(input)) {
      if (value) out.set(String(key), normalizeRoot(value));
    }
  }

  return out;
}

/**
 * ViewResolver adds namespaces, themes and tenant override chains while preserving
 * loader compatibility by returning ordinary absolute `.rnv` file paths.
 */
export class ViewResolver {
  constructor(options = {}) {
    if (!options.root) throw new Error('[ViewResolver] root option is required.');
    this.root = normalizeRoot(options.root);
    this.allowAbsolutePaths = options.allowAbsolutePaths !== false;
    this.strictRoot = options.strictRoot !== false;
    this.namespaces = normalizeMap(options.namespaces);
    this.themeRoots = normalizeMap(options.themes || options.themeRoots);
    this.tenantRoots = normalizeMap(options.tenants || options.tenantRoots);
    this.defaultTheme = options.theme || null;
    this.defaultTenant = options.tenant || null;
    this.cache = new Map();
  }

  namespace(name, root) {
    this.namespaces.set(String(name), normalizeRoot(root));
    this.cache.clear();
    return this;
  }

  theme(name, root) {
    if (root === undefined) {
      this.defaultTheme = name == null ? null : String(name);
      this.cache.clear();
      return this;
    }
    this.themeRoots.set(String(name), normalizeRoot(root));
    this.cache.clear();
    return this;
  }

  tenant(name, root) {
    if (root === undefined) {
      this.defaultTenant = name == null ? null : String(name);
      this.cache.clear();
      return this;
    }
    this.tenantRoots.set(String(name), normalizeRoot(root));
    this.cache.clear();
    return this;
  }

  async resolve(viewName, options = {}) {
    const raw = String(viewName ?? '').trim();
    if (!raw) throw new Error('[rawnode-view] Empty view name.');

    const tenant = options.tenant === undefined ? this.defaultTenant : options.tenant;
    const theme = options.theme === undefined ? this.defaultTheme : options.theme;
    const cacheKey = JSON.stringify([raw, tenant || '', theme || '']);
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    if (isAbsolute(raw)) {
      if (!this.allowAbsolutePaths) {
        throw new Error(`[rawnode-view] Absolute view paths are disabled. view="${raw}"`);
      }
      const normalized = normalizeViewName(raw);
      this.cache.set(cacheKey, normalized);
      return normalized;
    }

    const namespaced = this._splitNamespace(raw);
    const root = namespaced.namespace ? this.namespaces.get(namespaced.namespace) : this.root;
    if (!root) throw new Error(`[rawnode-view] Unknown view namespace "${namespaced.namespace}".`);

    const normalized = normalizeViewName(namespaced.name);
    const candidates = [];

    if (!namespaced.namespace && tenant && this.tenantRoots.has(String(tenant))) {
      candidates.push(resolve(this.tenantRoots.get(String(tenant)), normalized));
    }

    if (!namespaced.namespace && theme && this.themeRoots.has(String(theme))) {
      candidates.push(resolve(this.themeRoots.get(String(theme)), normalized));
    }

    candidates.push(resolve(root, normalized));

    for (const candidate of candidates) {
      const safe = assertInsideRoot(candidate, this._rootForCandidate(candidate, root), 'view');
      if (await exists(safe)) {
        this.cache.set(cacheKey, safe);
        return safe;
      }
    }

    const fallback = assertInsideRoot(candidates[candidates.length - 1], root, 'view');
    this.cache.set(cacheKey, fallback);
    return fallback;
  }

  _splitNamespace(value) {
    const idx = value.indexOf('::');
    if (idx === -1) return { namespace: null, name: value };
    return { namespace: value.slice(0, idx), name: value.slice(idx + 2) };
  }

  _rootForCandidate(candidate, defaultRoot) {
    const roots = [defaultRoot, ...this.namespaces.values(), ...this.themeRoots.values(), ...this.tenantRoots.values()];
    const resolved = resolve(candidate);
    for (const root of roots) {
      const r = normalizeRoot(root);
      if (resolved === r || resolved.startsWith(r + sep)) return r;
    }
    return defaultRoot;
  }
}

export { normalizeViewName, assertInsideRoot };
export default ViewResolver;

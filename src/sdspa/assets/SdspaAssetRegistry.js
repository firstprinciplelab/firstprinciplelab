'use strict';

import { SdspaAssetDescriptor } from '../contracts/SdspaAssetDescriptor.js';
import { SdspaConfigurationError } from '../core/errors.js';
import { deepFreeze } from '../core/support.js';

export class SdspaAssetRegistry {
  constructor(options = {}) {
    this.maxAssets = Math.max(1, Number(options.maxAssets || options.maxRecords || 10_000));
    this.strict = options.strict === true;
    this.assets = new Map();
    this.version = 0;
    this.updatedAt = null;
  }

  register(name, descriptor = null, options = {}) {
    const value = descriptor == null
      ? name
      : typeof descriptor === 'string'
        ? { id: String(name || descriptor), url: descriptor }
        : { ...descriptor, id: descriptor.id || name };
    const asset = SdspaAssetDescriptor.from(value, options.defaults || {});
    const existing = this.assets.get(asset.id);
    if (existing && existing.fingerprint !== asset.fingerprint && options.replace !== true) {
      throw new SdspaConfigurationError(`Conflicting SDSPA asset '${asset.id}'.`, { code: 'SDSPA_ASSET_CONFLICT' });
    }
    if (!existing && this.assets.size >= this.maxAssets) {
      throw new SdspaConfigurationError(`SDSPA asset registry exceeds ${this.maxAssets} entries.`, { code: 'SDSPA_ASSET_REGISTRY_LIMIT' });
    }
    this.assets.set(asset.id, asset);
    this.version++;
    this.updatedAt = new Date().toISOString();
    return asset;
  }

  registerMany(values, options = {}) {
    const output = [];
    if (Array.isArray(values)) {
      for (const entry of values) output.push(this.register(typeof entry === 'string' ? entry : entry.id || entry.name || entry.url, entry, options));
    } else {
      for (const [name, entry] of Object.entries(values || {})) output.push(this.register(name, entry, options));
    }
    return Object.freeze(output);
  }

  has(id) { return this.assets.has(String(id)); }
  get(id) { return this.assets.get(String(id)) || null; }

  resolve(values, options = {}) {
    const source = values == null ? [] : (Array.isArray(values) ? values : [values]);
    const roots = [];
    for (const entry of source.flat(Infinity)) {
      if (!entry) continue;
      if (entry instanceof SdspaAssetDescriptor) roots.push(entry);
      else if (typeof entry === 'string' && this.assets.has(entry)) roots.push(this.assets.get(entry));
      else if (typeof entry === 'string') {
        if (this.strict && options.allowInline !== true && !looksLikeUrl(entry)) throw new SdspaConfigurationError(`Unknown SDSPA asset '${entry}'.`, { code: 'SDSPA_ASSET_UNKNOWN' });
        roots.push(SdspaAssetDescriptor.from({ id: entry, url: entry }, options.defaults || {}));
      } else roots.push(SdspaAssetDescriptor.from(entry, options.defaults || {}));
    }
    return topological(roots, this.assets);
  }

  remove(id) { const removed = this.assets.delete(String(id)); if (removed) this.version++; return removed; }
  clear() { const count = this.assets.size; this.assets.clear(); this.version++; this.updatedAt = new Date().toISOString(); return count; }

  snapshot() {
    return deepFreeze({
      version: this.version,
      updatedAt: this.updatedAt,
      count: this.assets.size,
      maxAssets: this.maxAssets,
      assets: Object.fromEntries([...this.assets].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => [key, value.toJSON()])),
    });
  }

  close() { this.clear(); }
}

function topological(roots, registry) {
  const output = [];
  const permanent = new Set();
  const temporary = new Set();
  const visit = (asset) => {
    if (permanent.has(asset.id)) return;
    if (temporary.has(asset.id)) throw new SdspaConfigurationError(`Circular SDSPA asset dependency at '${asset.id}'.`, { code: 'SDSPA_ASSET_DEPENDENCY_CYCLE' });
    temporary.add(asset.id);
    for (const dependency of asset.dependencies || []) {
      const candidate = registry.get(dependency) || roots.find((entry) => entry.id === dependency);
      if (!candidate) throw new SdspaConfigurationError(`Missing SDSPA asset dependency '${dependency}' for '${asset.id}'.`, { code: 'SDSPA_ASSET_DEPENDENCY_MISSING' });
      visit(candidate);
    }
    temporary.delete(asset.id);
    permanent.add(asset.id);
    output.push(asset);
  };
  for (const asset of roots) visit(asset);
  return Object.freeze(output);
}
function looksLikeUrl(value) { return /^([./#]|[A-Za-z][A-Za-z0-9+.-]*:)/.test(String(value)); }

export default SdspaAssetRegistry;

'use strict';

// src/view/cache/ViewCacheManager.js

/**
 * Public cache facade for RawNode View.
 * It intentionally wraps existing loader/markdown caches instead of replacing them.
 */
export class ViewCacheManager {
  constructor(options = {}) {
    this.view = options.view || null;
    this.RawNodeCache = options.RawNodeCache || null;
    this.clearViewCaches = options.clearViewCaches || null;
    this.load = options.load || null;
    this.instanceCache = options.instanceCache || null;
    this.manifest = options.manifest || null;
  }

  async clear(options = null) {
    if (typeof this.clearViewCaches === 'function') return await this.clearViewCaches(options || undefined);
    if (this.instanceCache && typeof this.instanceCache.clear === 'function') return this.instanceCache.clear();
    return 0;
  }

  async forget(viewName) {
    if (!viewName) return 0;
    if (typeof this.clearViewCaches !== 'function') return 0;
    let filePath = null;
    try { filePath = await this.view?._resolveViewName?.(viewName, {}); } catch {}
    return await this.clearViewCaches(filePath
      ? { filePath, viewName, rootDir: this.view?.root }
      : { viewName, rootDir: this.view?.root });
  }

  async warm(views = [], options = {}) {
    const list = Array.isArray(views) ? views : [views];
    const warmed = [];
    const failed = [];

    if (!this.view || typeof this.view.render !== 'function') {
      return { warmed, failed: list.map((viewName) => ({ viewName, error: 'view instance missing' })) };
    }

    for (const viewName of list) {
      if (!viewName) continue;
      try {
        await this.view.render(viewName, options.data || {}, options.render || null);
        warmed.push(String(viewName));
      } catch (error) {
        failed.push({ viewName: String(viewName), error: error?.message || String(error) });
        if (options.failFast) throw error;
      }
    }

    return { warmed, failed };
  }

  snapshot() {
    return {
      instanceCache: this._cacheStats(this.instanceCache),
      manifest: this.manifest?.snapshot?.() || null,
    };
  }

  _cacheStats(cache) {
    if (!cache) return null;
    const store = cache.store || null;
    const size = typeof store?.size === 'number'
      ? store.size
      : (typeof store?.map?.size === 'number' ? store.map.size : undefined);
    return {
      size,
      keys: typeof store?.keys === 'function' ? Array.from(store.keys()).length : size,
    };
  }
}

export default ViewCacheManager;

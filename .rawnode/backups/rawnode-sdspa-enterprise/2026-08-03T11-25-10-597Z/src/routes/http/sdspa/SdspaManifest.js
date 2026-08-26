'use strict';

// src/http/sdspa/SdspaManifest.js
// In-memory SDSPA route/component manifest for diagnostics, route:list, and tooling.

export class SdspaManifest {
  constructor(options = {}) {
    this.maxRoutes = Number.isFinite(Number(options.maxRoutes)) ? Math.max(1, Math.trunc(Number(options.maxRoutes))) : 10_000;
    this.routes = new Map();
    this.components = new Map();
    this.createdAt = Date.now();
    this.updatedAt = this.createdAt;
  }

  register(route = {}) {
    const path = String(route.path || route.url || '').trim();
    if (!path) return null;

    const entry = {
      path,
      method: String(route.method || 'GET').toUpperCase(),
      name: route.name || null,
      component: route.component || route.componentName || null,
      layout: route.layout === false ? false : (route.layout || null),
      target: route.target || '#app',
      layoutTarget: route.layoutTarget || null,
      regions: Array.isArray(route.regions) ? route.regions.slice() : [],
      middleware: Array.isArray(route.middleware) ? route.middleware.slice() : [],
      meta: route.meta && typeof route.meta === 'object' ? { ...route.meta } : null,
      updatedAt: Date.now(),
    };

    this.routes.set(path, entry);
    if (entry.component) this.components.set(String(entry.component), { name: String(entry.component), lastPath: path, updatedAt: entry.updatedAt });
    this.updatedAt = entry.updatedAt;

    if (this.routes.size > this.maxRoutes) {
      const first = this.routes.keys().next().value;
      if (first) this.routes.delete(first);
    }

    return entry;
  }

  has(path) {
    return this.routes.has(String(path || ''));
  }

  get(path) {
    return this.routes.get(String(path || '')) || null;
  }

  list() {
    return Array.from(this.routes.values()).sort((a, b) => a.path.localeCompare(b.path));
  }

  componentList() {
    return Array.from(this.components.values()).sort((a, b) => a.name.localeCompare(b.name));
  }

  clear() {
    const count = this.routes.size;
    this.routes.clear();
    this.components.clear();
    this.updatedAt = Date.now();
    return count;
  }

  snapshot() {
    return {
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
      routes: this.list(),
      components: this.componentList(),
      counts: {
        routes: this.routes.size,
        components: this.components.size,
      },
    };
  }
}

export default SdspaManifest;

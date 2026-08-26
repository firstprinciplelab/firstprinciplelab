'use strict';

function normalizeName(name) {
  return String(name || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/\./g, '/')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\/{2,}/g, '/');
}

function normalizeResult(value) {
  if (value == null) return document.createDocumentFragment();
  if (value?.nodeType != null) return value;
  if (typeof value === 'string') {
    const template = document.createElement('template');
    template.innerHTML = value;
    return template.content;
  }
  if (value?.node?.nodeType != null) return value.node;
  throw new TypeError('A registered RMVC view must return a DOM Node, DocumentFragment, string, or { node }.');
}

/**
 * Build-free browser view engine consumed by core/Router.js.
 * It intentionally avoids /build/views and browser-side .rnv fetching.
 */
export class ViewRegistryEngine {
  constructor(options = {}) {
    this.views = new Map();
    this.options = options;
  }

  register(name, renderer, options = {}) {
    const key = normalizeName(name);
    if (!key || typeof renderer !== 'function') {
      throw new TypeError('ViewRegistryEngine.register(name, renderer) requires a valid name and function.');
    }
    if (this.views.has(key) && options.replace !== true) {
      throw new Error(`RMVC view '${key}' is already registered.`);
    }
    this.views.set(key, renderer);
    return this;
  }

  registerMany(definitions = {}, options = {}) {
    for (const [name, renderer] of Object.entries(definitions || {})) {
      this.register(name, renderer, options);
    }
    return this;
  }

  has(name) {
    return this.views.has(normalizeName(name));
  }

  async render(name, data = {}, options = {}) {
    const key = normalizeName(name);
    const renderer = this.views.get(key);
    if (!renderer) {
      const error = new Error(`RMVC view '${key}' is not registered.`);
      error.name = 'RmvcViewNotFoundError';
      error.code = 'RMVC_VIEW_NOT_FOUND';
      error.details = { view: key, available: [...this.views.keys()].sort() };
      throw error;
    }

    const value = await renderer(data, {
      ...options,
      name: key,
      engine: this,
    });

    return normalizeResult(value);
  }

  snapshot() {
    return {
      count: this.views.size,
      views: [...this.views.keys()].sort(),
    };
  }
}

export default ViewRegistryEngine;

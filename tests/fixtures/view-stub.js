'use strict';

export {
  ImportMapManager,
  ImportMapConfigurationError,
  registerImportMapCommands,
} from '../../src/view/importmap/index.js';

class TrustedHtml {
  constructor(html, meta = null) {
    this.__rnSafeHtml = 1;
    this.html = String(html || '');
    this.meta = meta;
  }
  toString() { return this.html; }
  [Symbol.toPrimitive]() { return this.html; }
}

export class RawView {
  constructor(options = {}) {
    this.options = options;
    this.root = options.root;
    this.compiler = options.compiler;
    this.hydrate = options.hydrate;
    this.helpers = Object.create(null);
    this.directivesMap = Object.create(null);
    this.composers = [];
    this.cacheManager = { close() {}, snapshot() { return {}; } };
    this.profiler = {};
    this.manifest = null;
    this.security = {
      trusted(html, meta) { return new TrustedHtml(html, meta); },
    };
  }
  setDocsResolver(value) { this.docsResolver = value; return this; }
  share(value) { this.shared = { ...(this.shared || {}), ...(value || {}) }; return this; }
  helper(value, fn) {
    if (value && typeof value === 'object') Object.assign(this.helpers, value);
    else this.helpers[value] = fn;
    return this;
  }
  directives(value) { Object.assign(this.directivesMap, value || {}); return this; }
  composer(pattern, callback, options) { this.composers.push({ pattern, callback, options }); return this; }
  markdownExtension() { return this; }
  useManifest(manifest) { this.manifest = manifest; return this; }
  warm() { return Promise.resolve({ warmed: [], failed: [] }); }
  close() { return Promise.resolve(this); }
}

export class ViewManifest {
  static async fromFile() { return new ViewManifest(); }
}

export function registerViewCommands(app) { return app; }

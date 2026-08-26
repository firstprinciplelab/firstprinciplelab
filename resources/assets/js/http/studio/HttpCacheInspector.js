'use strict';
export class HttpCacheInspector {
  constructor(runtime = null) { this.runtime = runtime || globalThis.RawNode?.httpStudio || null; }
  snapshot() { const value = this.runtime?.snapshot?.() || {}; return Object.freeze({ area: 'cache', value: value['cache'] || value }); }
}
export default HttpCacheInspector;

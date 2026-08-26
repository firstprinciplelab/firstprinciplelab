'use strict';
export class HttpClientInspector {
  constructor(runtime = null) { this.runtime = runtime || globalThis.RawNode?.httpStudio || null; }
  snapshot() { const value = this.runtime?.snapshot?.() || {}; return Object.freeze({ area: 'clients', value: value['clients'] || value }); }
}
export default HttpClientInspector;

'use strict';
export class HttpOpenApiInspector {
  constructor(runtime = null) { this.runtime = runtime || globalThis.RawNode?.httpStudio || null; }
  snapshot() { const value = this.runtime?.snapshot?.() || {}; return Object.freeze({ area: 'openapi', value: value['openapi'] || value }); }
}
export default HttpOpenApiInspector;

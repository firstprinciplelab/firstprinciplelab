'use strict';
export class HttpSecurityInspector {
  constructor(runtime = null) { this.runtime = runtime || globalThis.RawNode?.httpStudio || null; }
  snapshot() { const value = this.runtime?.snapshot?.() || {}; return Object.freeze({ area: 'security', value: value['security'] || value }); }
}
export default HttpSecurityInspector;

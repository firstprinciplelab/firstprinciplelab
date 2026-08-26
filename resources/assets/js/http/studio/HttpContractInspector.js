'use strict';
export class HttpContractInspector {
  constructor(runtime = null) { this.runtime = runtime || globalThis.RawNode?.httpStudio || null; }
  snapshot() { const value = this.runtime?.snapshot?.() || {}; return Object.freeze({ area: 'contracts', value: value['contracts'] || value }); }
}
export default HttpContractInspector;

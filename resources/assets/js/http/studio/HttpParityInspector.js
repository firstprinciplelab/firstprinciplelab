'use strict';
export class HttpParityInspector {
  constructor(runtime = null) { this.runtime = runtime || globalThis.RawNode?.httpStudio || null; }
  snapshot() { const value = this.runtime?.snapshot?.() || {}; return Object.freeze({ area: 'parity', value: value['parity'] || value }); }
}
export default HttpParityInspector;

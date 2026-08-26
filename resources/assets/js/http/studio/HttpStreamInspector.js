'use strict';
export class HttpStreamInspector {
  constructor(runtime = null) { this.runtime = runtime || globalThis.RawNode?.httpStudio || null; }
  snapshot() { const value = this.runtime?.snapshot?.() || {}; return Object.freeze({ area: 'streaming', value: value['streaming'] || value }); }
}
export default HttpStreamInspector;

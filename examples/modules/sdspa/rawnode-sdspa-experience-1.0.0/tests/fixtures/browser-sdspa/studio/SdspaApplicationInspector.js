'use strict';
export class SdspaApplicationInspector {
  constructor(runtime = null) { this.runtime = runtime || globalThis.RawNode?.sdspaStudio || null; }
  snapshot() { const value = this.runtime?.snapshot?.() || {}; return Object.freeze({ area: 'application', value: value.application || value.client?.application || value }); }
}
export default SdspaApplicationInspector;

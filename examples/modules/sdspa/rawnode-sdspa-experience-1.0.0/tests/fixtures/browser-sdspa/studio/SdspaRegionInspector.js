'use strict';
export class SdspaRegionInspector {
  constructor(runtime = null) { this.runtime = runtime || globalThis.RawNode?.sdspaStudio || null; }
  snapshot() { const value = this.runtime?.snapshot?.() || {}; return Object.freeze({ area: 'regions', value: value.regions || value.client?.regions || value }); }
}
export default SdspaRegionInspector;

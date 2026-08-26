'use strict';
export class SdspaAssetInspector {
  constructor(runtime = null) { this.runtime = runtime || globalThis.RawNode?.sdspaStudio || null; }
  snapshot() { const value = this.runtime?.snapshot?.() || {}; return Object.freeze({ area: 'assets', value: value.assets || value.client?.assets || value }); }
}
export default SdspaAssetInspector;

'use strict';
export class SdspaHeadInspector {
  constructor(runtime = null) { this.runtime = runtime || globalThis.RawNode?.sdspaStudio || null; }
  snapshot() { const value = this.runtime?.snapshot?.() || {}; return Object.freeze({ area: 'head', value: value.head || value.client?.head || value }); }
}
export default SdspaHeadInspector;

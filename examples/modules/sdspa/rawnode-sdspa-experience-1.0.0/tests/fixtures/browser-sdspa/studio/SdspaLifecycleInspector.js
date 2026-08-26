'use strict';
export class SdspaLifecycleInspector {
  constructor(runtime = null) { this.runtime = runtime || globalThis.RawNode?.sdspaStudio || null; }
  snapshot() { const value = this.runtime?.snapshot?.() || {}; return Object.freeze({ area: 'client', value: value.client || value.client?.client || value }); }
}
export default SdspaLifecycleInspector;

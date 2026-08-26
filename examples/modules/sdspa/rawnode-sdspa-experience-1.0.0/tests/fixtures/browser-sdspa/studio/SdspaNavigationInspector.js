'use strict';
export class SdspaNavigationInspector {
  constructor(runtime = null) { this.runtime = runtime || globalThis.RawNode?.sdspaStudio || null; }
  snapshot() { const value = this.runtime?.snapshot?.() || {}; return Object.freeze({ area: 'events', value: value.events || value.client?.events || value }); }
}
export default SdspaNavigationInspector;

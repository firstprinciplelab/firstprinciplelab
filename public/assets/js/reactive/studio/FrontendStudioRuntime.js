'use strict';

export class FrontendStudioRuntime {
  constructor(options = {}) {
    this.runtime = options.runtime || globalThis.RawNode?.reactive || null;
    this.manifest = options.manifest || null;
    this.startedAt = Date.now();
  }
  snapshot() {
    return Object.freeze({
      version: '1.0.0',
      runtime: this.runtime?.snapshot?.() || this.runtime?.health?.() || null,
      manifest: this.manifest ? { buildId: this.manifest.buildId, schemaVersion: this.manifest.schemaVersion } : null,
      customElements: typeof customElements !== 'undefined' ? true : false,
      documentReady: typeof document !== 'undefined' ? document.readyState : 'unavailable',
      uptimeMs: Date.now() - this.startedAt,
    });
  }
  components() { return Object.freeze([...(this.manifest?.components || [])]); }
  routes() { return Object.freeze([...(this.manifest?.routes || [])]); }
  hydration() { return Object.freeze(this.manifest?.hydration || { plans: [], issues: [] }); }
}
export default FrontendStudioRuntime;

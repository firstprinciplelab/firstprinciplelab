'use strict';
export class HttpUploadInspector {
  constructor(runtime = null) { this.runtime = runtime || globalThis.RawNode?.httpStudio || null; }
  snapshot() { const value = this.runtime?.snapshot?.() || {}; return Object.freeze({ area: 'uploads', value: value['uploads'] || value }); }
}
export default HttpUploadInspector;

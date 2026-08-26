'use strict';
export class HttpRouteInspector {
  constructor(runtime = null) { this.runtime = runtime || globalThis.RawNode?.httpStudio || null; }
  snapshot() { const value = this.runtime?.snapshot?.() || {}; return Object.freeze({ area: 'routes', value: value['routes'] || value }); }
}
export default HttpRouteInspector;

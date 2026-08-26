'use strict';
export class HttpWebhookInspector {
  constructor(runtime = null) { this.runtime = runtime || globalThis.RawNode?.httpStudio || null; }
  snapshot() { const value = this.runtime?.snapshot?.() || {}; return Object.freeze({ area: 'webhooks', value: value['webhooks'] || value }); }
}
export default HttpWebhookInspector;

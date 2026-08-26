'use strict';
export class WebhookRequest {
  constructor(data = {}) { this.method = data.method || 'POST'; this.url = data.url || data.absoluteUrl || ''; this.headers = Object.fromEntries(Object.entries(data.headers || {}).map(([key, value]) => [key.toLowerCase(), value])); this.rawBody = Buffer.isBuffer(data.rawBody) ? data.rawBody : Buffer.from(data.rawBody || ''); this.body = data.body || {}; this.query = data.query || {}; }
  static fromNode(req, body, rawBody = null) { const protocol = req.socket?.encrypted ? 'https' : 'http'; const host = req.headers?.host || 'localhost'; return new WebhookRequest({ method: req.method, url: `${protocol}://${host}${req.url}`, headers: req.headers, body, rawBody: rawBody || JSON.stringify(body || {}) }); }
}
export default WebhookRequest;

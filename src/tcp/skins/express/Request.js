'use strict';

export class Request {
  constructor(socket, data = {}, params = {}, context = {}) {
    this.socket = socket;
    this.body = data.body ?? {};
    this.path = String(data.path || '/');
    this.method = String(data.method || 'GET').toUpperCase();
    this.headers = data.headers && typeof data.headers === 'object' ? data.headers : {};
    this.params = params || {};
    this.query = data.query && typeof data.query === 'object' ? data.query : {};
    this.id = data.id ?? data.reqId ?? null;
    this.meta = data.meta && typeof data.meta === 'object' ? data.meta : {};
    this.context = context.connection || null;
    this.signal = context.signal || null;
    this.app = context.app || null;
    this.container = context.container || null;
    this.user = this.context?.principal || null;
    this.tenantId = this.context?.tenantId || null;
  }
  header(name, fallback = undefined) { const key = String(name).toLowerCase(); for (const [header, value] of Object.entries(this.headers)) if (header.toLowerCase() === key) return value; return fallback; }
}
export default Request;

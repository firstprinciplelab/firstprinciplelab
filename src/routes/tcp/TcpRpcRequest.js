'use strict';

export class TcpRpcRequest {
  constructor(native, route, options = {}) {
    this.native = native;
    this.id = native?.id ?? null;
    this.method = native?.method || route.method;
    this.path = native?.path || route.path;
    this.body = native?.body;
    this.payload = native?.body;
    this.headers = native?.headers || Object.create(null);
    this.params = native?.params || Object.create(null);
    this.query = native?.query || Object.create(null);
    this.socket = native?.socket || options.socket || null;
    this.context = native?.context || options.context || null;
    this.signal = native?.signal || options.signal || null;
    this.app = native?.app || options.app || null;
    this.container = native?.container || options.container || this.app?.container || null;
    this.user = native?.user || this.context?.principal || null;
    this.tenant = native?.tenantId || this.context?.tenantId || null;
    this.tenantId = this.tenant?.id || this.tenant || null;
    this.route = route;
    this.receivedAt = Date.now();
  }
  header(name, fallback = undefined) { return this.native?.header?.(name, fallback) ?? findHeader(this.headers, name, fallback); }
  input(name, fallback = undefined) { return this.body && typeof this.body === 'object' && name in this.body ? this.body[name] : fallback; }
}
function findHeader(headers, name, fallback) { const wanted = String(name).toLowerCase(); for (const [key, value] of Object.entries(headers || {})) if (key.toLowerCase() === wanted) return value; return fallback; }
export default TcpRpcRequest;



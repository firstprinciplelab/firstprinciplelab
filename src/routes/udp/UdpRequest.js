'use strict';

export class UdpRequest {
  constructor(native = {}, route, options = {}) {
    this.id = native.id ?? null;
    this.path = String(native.path || route.path);
    this.event = this.path;
    this.body = native.body;
    this.payload = native.body;
    this.rinfo = native.rinfo || Object.create(null);
    this.peer = native.peer || null;
    this.session = native.peer || null;
    this.reliable = typeof native.reliable === 'boolean' ? native.reliable : null;
    this.validated = native.peer?.validated === true;
    this.user = options.user || native.peer?.user || native.peer?.principal || null;
    this.tenant = options.tenant || native.peer?.tenant || native.peer?.tenantId || null;
    this.tenantId = this.tenant?.id || this.tenant || null;
    this.receivedAt = options.receivedAt || Date.now();
    this.route = route;
    this.params = options.params || Object.create(null);
    this.signal = options.signal || native.peer?.signal || null;
    this.app = options.app || null;
    this.container = options.container || this.app?.container || null;
    this.context = options.context || Object.create(null);
  }
}
export default UdpRequest;



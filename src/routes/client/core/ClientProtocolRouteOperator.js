'use strict';

import { clientRouteError } from './errors/ClientProtocolRouteError.js';

export class ClientProtocolRouteOperator {
  constructor(router, route, params = {}, flags = {}) {
    this.router = router;
    this.routeDefinition = route;
    this.params = Object.freeze({ ...(params || {}) });
    this.flags = { ...(flags || {}) };
  }

  timeout(milliseconds) { return this.clone({ timeoutMs: Math.max(0, Number(milliseconds) || 0) }); }
  signal(signal) { return this.clone({ signal }); }
  idempotencyKey(key) { return this.clone({ idempotencyKey: key == null ? null : String(key) }); }
  reliable(enabled = true) { return this.clone({ reliable: enabled === true }); }
  volatile(enabled = true) { return this.clone({ volatile: enabled === true }); }

  async request(payload, options = {}) {
    return await this.execute('request', payload, options);
  }

  async send(payload, options = {}) {
    return await this.execute('send', payload, options);
  }

  async notify(payload, options = {}) {
    return await this.execute('notify', payload, options);
  }

  async execute(mode, payload, options = {}) {
    if (!this.routeDefinition) {
      throw clientRouteError('Client route is unavailable.', 'CLIENT_ROUTE_NOT_FOUND');
    }
    return await this.router.executeOutgoing(this.routeDefinition, payload, this.params, {
      ...this.flags,
      ...options,
      mode,
    });
  }

  snapshot() {
    return Object.freeze({
      route: this.routeDefinition?.manifest || null,
      params: this.params,
      flags: Object.freeze({ ...this.flags }),
    });
  }

  clone(flags) {
    return new this.constructor(this.router, this.routeDefinition, this.params, {
      ...this.flags,
      ...flags,
    });
  }
}

export default ClientProtocolRouteOperator;

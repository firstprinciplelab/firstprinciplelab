'use strict';

import { MicroserviceClient } from './MicroserviceClient.js';

export class ServiceClientFactory {
  constructor(options = {}) { this.options = options; this.clients = new Map(); }
  client(service, options = {}) { const key = `${service}:${JSON.stringify(options.cacheKey || {})}`; if (options.fresh !== true && this.clients.has(key)) return this.clients.get(key); const client = new MicroserviceClient(service, { ...this.options, ...options }).proxy(); if (options.fresh !== true) this.clients.set(key, client); return client; }
  clear(service = null) { if (service == null) this.clients.clear(); else for (const key of this.clients.keys()) if (key.startsWith(`${service}:`)) this.clients.delete(key); }
  snapshot() { return { clients: this.clients.size, services: [...new Set([...this.clients.keys()].map((key) => key.split(':', 1)[0]))] }; }
}
export default ServiceClientFactory;

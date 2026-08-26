'use strict';

import { HttpConfigurationError } from '../errors/index.js';
import { Http1Transport } from './Http1Transport.js';
import { Http2Transport } from './Http2Transport.js';

export class TransportRegistry {
  constructor(options = {}) {
    this.transports = new Map();
    this.owned = new Set();
    this.defaultName = options.default || 'http1';
    this.register('http1', options.http1 || new Http1Transport(options), { owned: !options.http1 });
    if (options.http2?.enabled || options.http2Transport) this.register('http2', options.http2Transport || new Http2Transport(options.http2 || {}), { owned: !options.http2Transport });
  }
  register(name, transport, options = {}) {
    if (!transport || typeof transport.request !== 'function') throw new TypeError('Transport must implement request().');
    const key = String(name);
    if (this.transports.has(key) && options.replace !== true) throw new HttpConfigurationError(`HTTP transport '${key}' is already registered.`, { code: 'HTTP_TRANSPORT_DUPLICATE' });
    this.transports.set(key, transport);
    if (options.owned === true) this.owned.add(transport);
    return this;
  }
  get(name = this.defaultName) { const transport = this.transports.get(String(name)); if (!transport) throw new HttpConfigurationError(`HTTP transport '${name}' is not registered.`, { code: 'HTTP_TRANSPORT_MISSING' }); return transport; }
  names() { return [...this.transports.keys()]; }
  async close() { await Promise.allSettled(Array.from(this.owned, (transport) => transport.close?.())); this.transports.clear(); this.owned.clear(); }
  diagnostics() { return Object.fromEntries(Array.from(this.transports, ([name, transport]) => [name, transport.diagnostics?.() || { available: true }])); }
}

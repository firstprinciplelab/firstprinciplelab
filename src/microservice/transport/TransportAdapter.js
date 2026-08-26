'use strict';

import { TransportError } from '../errors/MicroserviceError.js';

export class TransportAdapter {
  constructor(name, options = {}) { this.name = String(name); this.options = options; this.closed = false; this.stats = { calls: 0, successes: 0, failures: 0, bytesOut: 0, bytesIn: 0 }; }
  supports(instance) { return !!instance?.endpoint?.(this.name); }
  async call() { throw new TransportError(`Transport '${this.name}' does not implement call().`, { code: 'MICROSERVICE_TRANSPORT_NOT_IMPLEMENTED' }); }
  health() { return { ok: !this.closed, ready: !this.closed, name: this.name, stats: { ...this.stats } }; }
  snapshot() { return this.health(); }
  async close() { this.closed = true; }
}
export default TransportAdapter;

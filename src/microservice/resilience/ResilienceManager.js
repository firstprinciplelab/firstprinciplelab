'use strict';

import { CircuitBreaker } from './CircuitBreaker.js';
import { Bulkhead } from './Bulkhead.js';
import { RetryPolicy } from './RetryPolicy.js';

export class ResilienceManager {
  constructor(options = {}) { this.options = options; this.circuits = new Map(); this.bulkheads = new Map(); this.retry = new RetryPolicy(options.retry || {}); }
  key(service, operation, endpoint) { return `${service}.${operation}@${endpoint || 'unknown'}`; }
  circuit(key, overrides = {}) { if (!this.circuits.has(key)) this.circuits.set(key, new CircuitBreaker({ ...(this.options.circuit || {}), ...overrides })); return this.circuits.get(key); }
  bulkhead(key, overrides = {}) { if (!this.bulkheads.has(key)) this.bulkheads.set(key, new Bulkhead({ ...(this.options.bulkhead || {}), ...overrides })); return this.bulkheads.get(key); }
  async execute(key, work, options = {}) {
    const circuit = this.circuit(key, options.circuit); const bulkhead = this.bulkhead(key, options.bulkhead); circuit.allow(); const started = performance.now();
    try { const value = await bulkhead.execute(work, { signal: options.signal, queueTimeoutMs: options.queueTimeoutMs }); circuit.record({ ok: true, durationMs: performance.now() - started }); return value; }
    catch (error) { circuit.record({ ok: false, durationMs: performance.now() - started }); throw error; }
  }
  snapshot() { return { retry: this.retry.snapshot(), circuits: Object.fromEntries([...this.circuits].map(([key, value]) => [key, value.snapshot()])), bulkheads: Object.fromEntries([...this.bulkheads].map(([key, value]) => [key, value.snapshot()])) }; }
  close() { for (const bulkhead of this.bulkheads.values()) bulkhead.close(); this.bulkheads.clear(); this.circuits.clear(); }
}
export default ResilienceManager;

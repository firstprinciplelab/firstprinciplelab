'use strict';
import { TransportAdapter } from '../transport/TransportAdapter.js';
import { DeliveryState, operationResult } from '../delivery/DeliveryState.js';
export class FaultInjectingTransport extends TransportAdapter {
  constructor(name = 'fault', options = {}) { super(name, options); this.handler = options.handler || ((envelope) => envelope.payload); this.latencyMs = Number(options.latencyMs || 0); this.failures = [...(options.failures || [])]; }
  supports(instance) { return !!instance?.endpoint?.(this.name); }
  async call(instance, envelope, options = {}) { this.stats.calls++; if (this.latencyMs > 0) await new Promise((resolve, reject) => { const timer = setTimeout(resolve, this.latencyMs); options.signal?.addEventListener?.('abort', () => { clearTimeout(timer); reject(options.signal.reason); }, { once: true }); }); if (this.failures.length) { this.stats.failures++; const error = this.failures.shift(); error.delivery ||= DeliveryState.NOT_ADMITTED; throw error; } const value = await this.handler(envelope, instance, options); this.stats.successes++; return operationResult({ ok: true, delivery: DeliveryState.ACKNOWLEDGED, value, endpoint: instance.instanceId, transport: this.name }); }
}
export default FaultInjectingTransport;

'use strict';

import TransportAdapter from './TransportAdapter.js';
import { DeliveryState, operationResult } from '../delivery/DeliveryState.js';
import { TransportError } from '../errors/MicroserviceError.js';
import { estimateBytes, safeResolve } from '../support/safe.js';

export class RawNodeProtocolTransportAdapter extends TransportAdapter {
  constructor(name, options = {}) { super(name, options); this.app = options.app || null; this.bindings = options.bindings || defaultBindings(name); this.clientFactory = options.clientFactory || null; }
  async call(instance, envelope, options = {}) {
    const endpoint = instance.endpoint(this.name); const client = await this.resolveClient(endpoint, instance, options); const started = performance.now(); this.stats.calls++; this.stats.bytesOut += estimateBytes(envelope);
    try {
      const value = await invoke(this.name, client, endpoint, envelope, options); this.stats.successes++; this.stats.bytesIn += estimateBytes(value);
      return operationResult({ ok: true, delivery: value?.delivery || DeliveryState.ACKNOWLEDGED, value: value?.value ?? value, endpoint: instance.instanceId, transport: this.name, durationMs: performance.now() - started, metadata: value?.metadata || {} });
    } catch (cause) {
      this.stats.failures++;
      if (cause?.delivery) throw cause;
      throw new TransportError(cause?.message || `RawNode ${this.name} transport failed.`, { cause, code: cause?.code || `MICROSERVICE_${this.name.toUpperCase()}_TRANSPORT_ERROR`, retryable: cause?.retryable !== false, delivery: cause?.written === true ? DeliveryState.OUTCOME_UNKNOWN : DeliveryState.NOT_ADMITTED, endpoint: instance.instanceId, service: envelope.service, operation: envelope.operation });
    }
  }
  async resolveClient(endpoint, instance, options) { if (endpoint.client) return endpoint.client; if (typeof this.clientFactory === 'function') { const client = await this.clientFactory(endpoint, instance, options); if (client) return client; } for (const binding of endpoint.binding ? [endpoint.binding] : this.bindings) { const client = safeResolve(this.app, binding); if (client) return client; } throw new TransportError(`RawNode ${this.name} client is unavailable.`, { code: `MICROSERVICE_${this.name.toUpperCase()}_CLIENT_MISSING`, endpoint: instance.instanceId }); }
}
async function invoke(name, client, endpoint, envelope, options) {
  if (typeof client.call === 'function') return await client.call(endpoint.operation || envelope.operation, envelope, options);
  if (typeof client.request === 'function') return await client.request(endpoint.path || envelope.operation, envelope, options);
  if (typeof client.rpc === 'function') return await client.rpc(endpoint.method || 'POST', endpoint.path || `/microservice/${envelope.service}/${envelope.operation}`, envelope, options);
  if (typeof client.emitWithAck === 'function') return await client.emitWithAck(endpoint.event || `microservice:${envelope.service}:${envelope.operation}`, envelope, options);
  if (typeof client.emit === 'function' && name === 'ws') return await new Promise((resolve, reject) => client.emit(endpoint.event || `microservice:${envelope.service}:${envelope.operation}`, envelope, (value) => value?.ok === false ? reject(Object.assign(new Error(value.error?.message || 'WebSocket microservice call failed.'), value.error)) : resolve(value?.value ?? value)));
  if (typeof client.send === 'function') return await client.send(endpoint.path || `microservice.${envelope.service}.${envelope.operation}`, envelope, options);
  throw new TransportError(`RawNode ${name} client does not expose a supported call method.`, { code: `MICROSERVICE_${name.toUpperCase()}_CLIENT_CONTRACT_INVALID` });
}
function defaultBindings(name) { if (name === 'tcp') return ['tcp.client', 'tcp', 'tcp.manager']; if (name === 'ws') return ['ws.client', 'websocket.client', 'ws']; if (name === 'udp') return ['udp.client', 'udp']; if (name === 'unified') return ['unified.client', 'unified']; return [name]; }
export default RawNodeProtocolTransportAdapter;

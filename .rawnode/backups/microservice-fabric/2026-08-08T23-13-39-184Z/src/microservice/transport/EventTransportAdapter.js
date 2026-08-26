'use strict';

import TransportAdapter from './TransportAdapter.js';
import { DeliveryState, operationResult } from '../delivery/DeliveryState.js';
import { TransportError } from '../errors/MicroserviceError.js';
import { estimateBytes } from '../support/safe.js';

export class EventTransportAdapter extends TransportAdapter {
  constructor(events, options = {}) { super('events', options); this.events = events; this.outbox = options.outbox || null; this.prefix = options.prefix || 'microservice'; this.durable = options.durable === true; }
  supports(instance) { return !!this.events && (!!instance?.endpoint?.('events') || instance?.metadata?.events === true); }
  async call(instance, envelope, options = {}) {
    const started = performance.now(); this.stats.calls++; this.stats.bytesOut += estimateBytes(envelope); const eventName = instance.endpoint('events')?.event || `${this.prefix}:${envelope.service}:${envelope.operation}`;
    try {
      if (this.durable || options.durable === true) { if (!this.outbox) throw new TransportError('Durable event transport requires an outbox.', { code: 'MICROSERVICE_EVENT_OUTBOX_MISSING' }); const admission = await this.outbox.publish?.(eventName, envelope, { id: envelope.id, correlationId: envelope.correlationId, tenantId: envelope.tenantId }) ?? await this.outbox.add?.({ eventName, payload: envelope }); this.stats.successes++; return operationResult({ ok: true, delivery: DeliveryState.QUEUED, value: admission, endpoint: instance.instanceId, transport: 'events', durationMs: performance.now() - started }); }
      let value;
      if (typeof this.events.dispatchAsync === 'function') value = await this.events.dispatchAsync(eventName, envelope);
      else if (typeof this.events.emitAsync === 'function') value = await this.events.emitAsync(eventName, envelope);
      else if (typeof this.events.dispatch === 'function') value = this.events.dispatch(eventName, envelope);
      else if (typeof this.events.emit === 'function') value = this.events.emit(eventName, envelope);
      else throw new TransportError('RawNode Events does not expose a dispatch method.', { code: 'MICROSERVICE_EVENT_DISPATCH_MISSING' });
      this.stats.successes++; this.stats.bytesIn += estimateBytes(value); return operationResult({ ok: true, delivery: DeliveryState.ACKNOWLEDGED, value, endpoint: instance.instanceId, transport: 'events', durationMs: performance.now() - started });
    } catch (cause) { this.stats.failures++; throw new TransportError(cause?.message || 'Microservice event transport failed.', { cause, code: cause?.code || 'MICROSERVICE_EVENT_TRANSPORT_ERROR', retryable: true, delivery: this.durable ? DeliveryState.QUEUED : DeliveryState.NOT_ADMITTED, endpoint: instance.instanceId, service: envelope.service, operation: envelope.operation }); }
  }
}
export default EventTransportAdapter;

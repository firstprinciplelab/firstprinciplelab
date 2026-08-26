'use strict';

import TransportAdapter from './TransportAdapter.js';
import { DeliveryState, operationResult } from '../delivery/DeliveryState.js';
import { TransportError } from '../errors/MicroserviceError.js';
import { estimateBytes } from '../support/safe.js';

export class EventTransportAdapter extends TransportAdapter {
  constructor(events, options = {}) {
    super('events', options);
    this.events = events;
    this.outbox = options.outbox || null;
    this.prefix = options.prefix || 'microservice';
    this.durable = options.durable === true;
  }

  setOutbox(outbox) {
    this.outbox = outbox || null;
    return this;
  }

  async prepare() {
    if (this.durable && !this.hasDurableCapability()) {
      throw new TransportError('Durable event transport requires a RawNode Events outbox.', {
        code: 'MICROSERVICE_EVENT_OUTBOX_MISSING',
        retryable: false,
        delivery: DeliveryState.NOT_ADMITTED,
      });
    }
    return this;
  }

  hasDurableCapability() {
    return Boolean(
      this.outbox
      || typeof this.events?.dispatchDurable === 'function'
      || typeof this.events?.publishDurable === 'function',
    );
  }

  supports(instance) {
    return Boolean(
      this.events
      && (instance?.endpoint?.('events') || instance?.metadata?.events === true),
    );
  }

  async call(instance, envelope, options = {}) {
    const started = performance.now();
    this.stats.calls++;
    this.stats.bytesOut += estimateBytes(envelope);
    const eventName = instance.endpoint('events')?.event
      || `${this.prefix}:${envelope.service}:${envelope.operation}`;

    try {
      if (this.durable || options.durable === true) {
        if (!this.hasDurableCapability()) await this.prepare();
        const admission = await publishDurable(
          this.events,
          this.outbox,
          eventName,
          envelope,
          options,
        );
        this.stats.successes++;
        return operationResult({
          ok: true,
          delivery: DeliveryState.QUEUED,
          value: admission,
          endpoint: instance.instanceId,
          transport: 'events',
          durationMs: performance.now() - started,
        });
      }

      let value;
      if (typeof this.events.dispatchAsync === 'function') {
        value = await this.events.dispatchAsync(eventName, envelope);
      } else if (typeof this.events.emitAsync === 'function') {
        value = await this.events.emitAsync(eventName, envelope);
      } else if (typeof this.events.dispatch === 'function') {
        value = this.events.dispatch(eventName, envelope);
      } else if (typeof this.events.emit === 'function') {
        value = this.events.emit(eventName, envelope);
      } else {
        throw new TransportError('RawNode Events does not expose a dispatch method.', {
          code: 'MICROSERVICE_EVENT_DISPATCH_MISSING',
        });
      }

      this.stats.successes++;
      this.stats.bytesIn += estimateBytes(value);
      return operationResult({
        ok: true,
        delivery: DeliveryState.ACKNOWLEDGED,
        value,
        endpoint: instance.instanceId,
        transport: 'events',
        durationMs: performance.now() - started,
      });
    } catch (cause) {
      this.stats.failures++;
      if (cause instanceof TransportError && cause.code === 'MICROSERVICE_EVENT_OUTBOX_MISSING') {
        throw cause;
      }
      throw new TransportError(cause?.message || 'Microservice event transport failed.', {
        cause,
        code: cause?.code || 'MICROSERVICE_EVENT_TRANSPORT_ERROR',
        retryable: cause?.retryable !== false,
        delivery: cause?.delivery || DeliveryState.NOT_ADMITTED,
        endpoint: instance.instanceId,
        service: envelope.service,
        operation: envelope.operation,
      });
    }
  }

  health() {
    return {
      ...super.health(),
      durable: this.durable,
      outbox: Boolean(this.outbox),
      durableCapability: this.hasDurableCapability(),
      ready: !this.closed
        && Boolean(this.events)
        && (!this.durable || this.hasDurableCapability()),
    };
  }
}

async function publishDurable(events, outbox, eventName, envelope, options = {}) {
  const durableOptions = {
    id: envelope.id,
    version: 1,
    idempotencyKey: envelope.idempotencyKey || envelope.id,
    context: {
      requestId: envelope.requestId,
      correlationId: envelope.correlationId,
      causationId: envelope.causationId,
      tenantId: envelope.tenantId,
      principal: envelope.principal,
      traceparent: envelope.traceparent,
      tracestate: envelope.tracestate,
    },
    headers: {
      contractHash: envelope.contractHash,
      serviceVersion: envelope.serviceVersion,
      operationVersion: envelope.operationVersion,
      attemptId: envelope.attemptId,
    },
    meta: {
      service: envelope.service,
      operation: envelope.operation,
      delivery: options.operation?.delivery || null,
    },
  };

  if (outbox) {
    if (typeof outbox.enqueue === 'function') {
      return await outbox.enqueue(eventName, [envelope], durableOptions);
    }
    if (typeof outbox.publish === 'function') {
      return await outbox.publish(eventName, envelope, durableOptions);
    }
    if (typeof outbox.add === 'function') {
      return await outbox.add({
        eventName,
        payload: envelope,
        ...durableOptions,
      });
    }
    if (typeof outbox.dispatchDurable === 'function') {
      return await outbox.dispatchDurable(eventName, envelope);
    }
  }

  if (typeof events?.dispatchDurable === 'function') {
    const marker = typeof events.durableOptions === 'function'
      ? events.durableOptions(durableOptions)
      : null;
    return marker
      ? await events.dispatchDurable(eventName, envelope, marker)
      : await events.dispatchDurable(eventName, envelope);
  }
  if (typeof events?.publishDurable === 'function') {
    return await events.publishDurable(eventName, envelope, durableOptions);
  }

  throw new TransportError('Configured event outbox does not expose a durable publication contract.', {
    code: 'MICROSERVICE_EVENT_OUTBOX_CONTRACT_INVALID',
    retryable: false,
    delivery: DeliveryState.NOT_ADMITTED,
  });
}

export default EventTransportAdapter;

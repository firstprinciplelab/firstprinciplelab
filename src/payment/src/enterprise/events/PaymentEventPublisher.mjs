'use strict';

import { createId } from '../support/stable.mjs';

/**
 * Async lifecycle event publisher with local listeners, RawNode Events, Redis,
 * and an optional durable outbox. Listener failures are isolated by default.
 */
export class PaymentEventPublisher {
  constructor(options = {}) {
    this.listeners = new Map();
    this.emitter = options.emitter || null;
    this.dispatcher = options.dispatcher || options.events || null;
    this.redis = options.redis || null;
    this.outbox = options.outbox || null;
    this.persistOutbox = options.persistOutbox === true;
    this.channelPrefix = options.channelPrefix || 'rawnode:payment:';
    this.publishRedis = options.publishRedis === true;
    this.errorPolicy = options.listenerErrorPolicy || 'isolate';
    this.maxListeners = Math.max(1, Number(options.maxListeners || 1_000));
    this.logger = options.logger || null;
    this.metrics = options.metrics || null;
  }

  on(name, listener, options = {}) {
    if (typeof listener !== 'function') throw new TypeError('Payment event listeners must be functions.');
    const key = String(name);
    const entries = this.listeners.get(key) || [];
    if (entries.length >= this.maxListeners) throw new Error(`Payment event [${key}] reached its listener limit.`);
    entries.push({ listener, priority: Number(options.priority) || 10, once: options.once === true });
    entries.sort((a, b) => a.priority - b.priority);
    this.listeners.set(key, entries);
    return () => this.off(key, listener);
  }

  once(name, listener, options = {}) { return this.on(name, listener, { ...options, once: true }); }

  off(name, listener) {
    const key = String(name);
    const entries = this.listeners.get(key);
    if (!entries) return false;
    const next = entries.filter((entry) => entry.listener !== listener);
    if (next.length) this.listeners.set(key, next);
    else this.listeners.delete(key);
    return next.length !== entries.length;
  }

  async publish(name, payload = {}, context = {}) {
    const event = Object.freeze({
      id: context.eventId || createId('evt'),
      name: String(name),
      payload,
      context: Object.freeze({
        operationId: context.operationId || null,
        traceId: context.traceId || null,
        requestId: context.requestId || null,
        tenantId: context.tenantId ?? null,
        actorId: context.actorId ?? null,
        provider: context.provider || null,
        providerAccount: context.providerAccount || null,
      }),
      occurredAt: context.occurredAt || new Date().toISOString(),
      schemaVersion: 1,
    });

    let outboxRecord = null;
    if (this.persistOutbox && this.outbox && context.skipOutbox !== true) {
      try {
        outboxRecord = await this.outbox.append({
          id: event.id,
          event: event.name,
          payload: event,
          tenantId: event.context.tenantId,
          provider: event.context.provider,
          operationId: event.context.operationId,
          status: 'pending',
        });
      } catch (error) {
        this.metrics?.increment?.('outbox_failures', 1, { event: event.name, phase: 'append' });
        this.logger?.error?.('Payment outbox append failed.', { event: event.name, error: error?.message || String(error) });
        if (this.errorPolicy === 'propagate') throw error;
      }
    }

    const exact = (this.listeners.get(event.name) || []).map((entry) => ({ ...entry, key: event.name }));
    const wildcard = (this.listeners.get('*') || []).map((entry) => ({ ...entry, key: '*' }));
    const listeners = [...exact, ...wildcard];
    const listenerResults = await Promise.allSettled(listeners.map(async (entry) => {
      try { return await entry.listener(event); }
      finally { if (entry.once) this.off(entry.key, entry.listener); }
    }));

    const listenerFailures = listenerResults.filter((result) => result.status === 'rejected');
    if (listenerFailures.length) {
      this.metrics?.increment?.('event_listener_failures', listenerFailures.length, { event: event.name });
      for (const failure of listenerFailures) {
        this.logger?.error?.('Payment event listener failed.', {
          event: event.name,
          error: failure.reason?.message || String(failure.reason),
        });
      }
      if (this.errorPolicy === 'propagate') throw listenerFailures[0].reason;
    }

    const bridgeResults = await Promise.allSettled([
      this.#emit(event),
      this.#dispatch(event),
      this.#redis(event),
    ]);
    const bridgeFailure = bridgeResults.find((result) => result.status === 'rejected');
    if (bridgeFailure) {
      await this.outbox?.markFailed?.(outboxRecord?.id, bridgeFailure.reason).catch?.(() => {});
      this.metrics?.increment?.('event_bridge_failures', 1, { event: event.name });
      this.logger?.error?.('Payment event bridge failed.', {
        event: event.name,
        error: bridgeFailure.reason?.message || String(bridgeFailure.reason),
      });
      if (this.errorPolicy === 'propagate') throw bridgeFailure.reason;
    } else if (outboxRecord) {
      await this.outbox.markSent?.(outboxRecord.id).catch((error) => {
        this.logger?.error?.('Payment outbox acknowledgement failed.', {
          event: event.name,
          error: error?.message || String(error),
        });
      });
    }

    this.metrics?.increment?.('events_published', 1, { event: event.name });
    return { event, listenerResults, bridgeResults, outbox: outboxRecord };
  }

  snapshot() {
    return {
      eventNames: this.listeners.size,
      listeners: Array.from(this.listeners.values()).reduce((sum, entries) => sum + entries.length, 0),
      persistOutbox: this.persistOutbox,
      publishRedis: this.publishRedis,
      errorPolicy: this.errorPolicy,
    };
  }

  async #emit(event) {
    if (!this.emitter?.emit) return null;
    this.emitter.emit(event.name, event.payload, event);
    this.emitter.emit('payment:event', event);
    return true;
  }

  async #dispatch(event) {
    const target = this.dispatcher;
    if (!target) return null;
    if (typeof target.dispatchAsync === 'function') return target.dispatchAsync(event.name, event);
    if (typeof target.dispatch === 'function') return target.dispatch(event.name, event);
    if (typeof target.emit === 'function') return target.emit(event.name, event);
    return null;
  }

  async #redis(event) {
    if (!this.publishRedis || !this.redis) return null;
    const channel = `${this.channelPrefix}${event.name}`;
    const payload = JSON.stringify(event);
    if (typeof this.redis.publish === 'function') return this.redis.publish(channel, payload);
    if (typeof this.redis.sendCommand === 'function') return this.redis.sendCommand(['PUBLISH', channel, payload]);
    if (typeof this.redis.command === 'function') return this.redis.command(['PUBLISH', channel, payload]);
    throw new TypeError('Redis event bridge does not expose publish().');
  }
}

export default PaymentEventPublisher;

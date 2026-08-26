'use strict';

import { createId, stableHash } from '../support/stable.mjs';
import {
  PaymentValidationError,
  ProviderCapabilityError,
} from '../errors/PaymentError.mjs';
import { WebhookOrderingGuard } from './WebhookOrderingGuard.mjs';

export class WebhookProcessor {
  constructor(options = {}) {
    if (!options.inbox) throw new TypeError('WebhookProcessor requires a webhook inbox store.');
    this.providers = options.providers || null;
    this.inbox = options.inbox;
    this.queue = options.queue || null;
    this.events = options.events || null;
    this.metrics = options.metrics || null;
    this.logger = options.logger || null;
    this.redactor = options.redactor || null;
    this.maxBodyBytes = Number(options.maxBodyBytes ?? 2 * 1024 * 1024);
    this.processAsync = options.processAsync !== false;
    this.maxAttempts = Math.max(1, Number(options.maxAttempts || 8));
    this.processingLeaseMs = Math.max(1_000, Number(options.processingLeaseMs || 5 * 60_000));
    this.workerId = options.workerId || createId('webhook_worker');
    this.handlers = new Map();
    this.verifiers = new Map();
    this.ordering = options.ordering || new WebhookOrderingGuard(options.orderingOptions);
  }

  registerVerifier(provider, verifier) {
    if (!verifier || typeof verifier.verify !== 'function') {
      throw new TypeError('Payment webhook verifiers must expose verify(rawBody, headers, options).');
    }
    this.verifiers.set(String(provider).toLowerCase(), verifier);
    return this;
  }

  on(type, handler) {
    if (typeof handler !== 'function') throw new TypeError('Payment webhook handlers must be functions.');
    const key = String(type || '*');
    const handlers = this.handlers.get(key) || [];
    handlers.push(handler);
    this.handlers.set(key, handlers);
    return () => this.handlers.set(key, handlers.filter((entry) => entry !== handler));
  }

  async ingest(providerName, rawBody, headers = {}, options = {}) {
    const providerKey = String(providerName || '').trim().toLowerCase();
    if (!providerKey) throw new PaymentValidationError('Payment webhook provider is required.');
    const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody || '');
    if (body.length > (options.maxBodyBytes ?? this.maxBodyBytes)) {
      throw new PaymentValidationError('Payment webhook body exceeds the configured size limit.', {
        code: 'PAYMENT_WEBHOOK_TOO_LARGE',
        status: 413,
      });
    }

    const verification = await this.#verify(providerKey, body, headers, options);
    let payload = verification?.event;
    if (!payload) {
      try { payload = JSON.parse(body.toString('utf8')); }
      catch (cause) {
        throw new PaymentValidationError('Payment webhook body is not valid JSON.', {
          cause,
          code: 'PAYMENT_WEBHOOK_INVALID_JSON',
          status: 400,
        });
      }
    }

    const eventId = String(
      verification?.eventId
      || payload?.id
      || options.eventId
      || stableHash({ providerKey, body: body.toString('base64') }),
    );
    const eventType = String(verification?.type || payload?.type || options.eventType || 'unknown');
    const tenantId = options.tenantId || options.context?.tenantId || null;
    const resourceId = payload?.data?.object?.id || payload?.object?.id || null;
    const eventTimestamp = Number(payload?.created || payload?.timestamp || verification?.timestamp || 0);
    const orderingKey = resourceId ? `${tenantId || '_'}:${providerKey}:${resourceId}` : null;
    const order = this.ordering.accept(orderingKey, eventTimestamp);

    const record = {
      provider: providerKey,
      eventId,
      eventType,
      tenantId,
      status: order.stale ? 'stale' : 'received',
      payload,
      verification: sanitizeVerification(verification),
      resourceId,
      eventTimestamp,
      traceId: options.context?.traceId || null,
      requestId: options.context?.requestId || null,
      receivedAt: new Date().toISOString(),
      attempts: 0,
    };

    const reserved = await this.inbox.reserve(providerKey, eventId, record);
    this.metrics?.increment?.('webhooks_received', 1, { provider: providerKey, type: eventType });
    if (reserved.duplicate) {
      this.metrics?.increment?.('webhooks_duplicate', 1, { provider: providerKey, type: eventType });
      return {
        accepted: true,
        duplicate: true,
        queued: false,
        stale: reserved.record?.status === 'stale',
        eventId,
      };
    }

    if (order.stale) {
      this.metrics?.increment?.('webhooks_stale', 1, { provider: providerKey, type: eventType });
      return { accepted: true, duplicate: false, queued: false, stale: true, eventId };
    }

    if (this.processAsync && this.queue) {
      await this.#enqueue(providerKey, eventId, tenantId, record);
      return { accepted: true, duplicate: false, queued: true, stale: false, eventId };
    }

    await this.process(providerKey, eventId, tenantId);
    return { accepted: true, duplicate: false, queued: false, stale: false, eventId };
  }

  async process(providerName, eventId, tenantId = null) {
    const providerKey = String(providerName).toLowerCase();
    const existing = await this.inbox.get(providerKey, eventId, tenantId);
    if (!existing) throw new PaymentValidationError(`Webhook inbox record [${eventId}] was not found.`);
    if (existing.status === 'processed') return { processed: true, duplicate: true, eventId };
    if (existing.status === 'stale') return { processed: false, stale: true, eventId };

    let record;
    if (typeof this.inbox.claim === 'function') {
      record = await this.inbox.claim(providerKey, eventId, {
        owner: this.workerId,
        leaseMs: this.processingLeaseMs,
        tenantId,
      });
      if (!record) {
        const current = await this.inbox.get(providerKey, eventId, tenantId);
        if (current?.status === 'processed') return { processed: true, duplicate: true, eventId };
        if (current?.status === 'stale') return { processed: false, stale: true, eventId };
        return { processed: false, duplicate: true, inProgress: true, eventId };
      }
    } else {
      const attempts = Number(existing.attempts || 0) + 1;
      record = await this.inbox.update(providerKey, eventId, {
        status: 'processing',
        attempts,
        processingOwner: this.workerId,
        processingAt: new Date().toISOString(),
        processingLeaseExpiresAt: new Date(Date.now() + this.processingLeaseMs).toISOString(),
      });
    }

    const attempts = Number(record.attempts || 1);

    try {
      const envelope = {
        provider: providerKey,
        eventId,
        type: record.eventType,
        payload: record.payload,
        tenantId: tenantId ?? record.tenantId ?? null,
        traceId: record.traceId,
        resourceId: record.resourceId,
        eventTimestamp: record.eventTimestamp,
        attempts,
      };
      const handlers = [
        ...(this.handlers.get(record.eventType) || []),
        ...(this.handlers.get('*') || []),
      ];
      for (const handler of handlers) await handler(envelope);

      await this.events?.publish?.('payment:webhook:processed', envelope, {
        tenantId: envelope.tenantId,
        traceId: record.traceId,
        provider: providerKey,
      });
      await this.events?.publish?.(`payment:webhook:${record.eventType}`, envelope, {
        tenantId: envelope.tenantId,
        traceId: record.traceId,
        provider: providerKey,
      });
      const completion = {
        status: 'processed',
        processedAt: new Date().toISOString(),
        lastError: null,
      };
      const finished = typeof this.inbox.finish === 'function'
        ? await this.inbox.finish(providerKey, eventId, this.workerId, completion)
        : await this.inbox.update(providerKey, eventId, completion);
      if (!finished) {
        throw new PaymentValidationError('Webhook processing lease was lost before completion.', {
          code: 'PAYMENT_WEBHOOK_LEASE_LOST',
          status: 409,
          details: { provider: providerKey, eventId },
        });
      }
      this.metrics?.increment?.('webhooks_processed', 1, { provider: providerKey, type: record.eventType });
      return { processed: true, duplicate: false, eventId };
    } catch (error) {
      const dead = attempts >= this.maxAttempts;
      const failure = {
        status: dead ? 'dead' : 'failed',
        lastError: error?.message || String(error),
        failedAt: new Date().toISOString(),
      };
      if (typeof this.inbox.finish === 'function') {
        await this.inbox.finish(providerKey, eventId, this.workerId, failure).catch(() => null);
      } else {
        await this.inbox.update(providerKey, eventId, failure);
      }
      this.metrics?.increment?.('webhooks_failed', 1, { provider: providerKey, type: record.eventType });
      await this.events?.publish?.('payment:webhook:failed', {
        provider: providerKey,
        eventId,
        type: record.eventType,
        tenantId: record.tenantId,
        code: error?.code || null,
        message: error?.message || String(error),
        dead,
      }, { tenantId: record.tenantId, traceId: record.traceId, provider: providerKey });
      throw error;
    }
  }

  async replay(providerName, eventId, options = {}) {
    const providerKey = String(providerName).toLowerCase();
    const record = await this.inbox.get(providerKey, eventId, options.tenantId);
    if (!record) throw new PaymentValidationError(`Webhook inbox record [${eventId}] was not found.`);
    await this.inbox.update(providerKey, eventId, { status: 'received', lastError: null, replayedAt: new Date().toISOString() });
    if (options.async !== false && this.queue) {
      await this.#enqueue(providerKey, eventId, record.tenantId, record);
      return { replayed: true, queued: true, eventId };
    }
    await this.process(providerKey, eventId, record.tenantId);
    return { replayed: true, queued: false, eventId };
  }

  list(options = {}) {
    return this.inbox.list(options);
  }

  snapshot() {
    return {
      processAsync: this.processAsync,
      maxBodyBytes: this.maxBodyBytes,
      maxAttempts: this.maxAttempts,
      processingLeaseMs: this.processingLeaseMs,
      workerId: this.workerId,
      handlers: Array.from(this.handlers, ([type, handlers]) => ({ type, count: handlers.length })),
      verifiers: Array.from(this.verifiers.keys()),
      inbox: this.inbox.snapshot?.() || null,
      ordering: this.ordering.snapshot?.() || null,
    };
  }

  async #verify(providerName, body, headers, options) {
    const verifier = this.verifiers.get(providerName);
    if (verifier) return verifier.verify(body, headers, options);
    if (!this.providers) throw new ProviderCapabilityError(providerName, 'webhooks.verify');
    const provider = this.providers.get(providerName, options.context || {});
    if (typeof provider.verifyWebhook !== 'function') throw new ProviderCapabilityError(providerName, 'webhooks.verify');
    return provider.verifyWebhook(body, headers, options);
  }

  async #enqueue(providerName, eventId, tenantId, record) {
    if (typeof this.queue.enqueueMessage === 'function') {
      await this.queue.enqueueMessage(
        { kind: 'payment.webhook', provider: providerName, eventId, tenantId },
        { type: 'payment.webhook', tenantId, traceId: record.traceId },
      );
      await this.inbox.update(providerName, eventId, { status: 'queued', queuedAt: new Date().toISOString() });
      return;
    }

    const task = this.queue.enqueue(
      () => this.process(providerName, eventId, tenantId),
      { priority: 10, payload: { providerName, eventId, tenantId } },
    );
    await this.inbox.update(providerName, eventId, { status: 'queued', queuedAt: new Date().toISOString() });
    task.catch(async (error) => {
      this.logger?.error?.('[payment:webhook:queue-failed]', this.redactor?.redact?.({
        provider: providerName,
        eventId,
        error,
      }) || { provider: providerName, eventId, error: error?.message || String(error) });
      await this.inbox.update(providerName, eventId, {
        status: 'failed',
        lastError: error?.message || String(error),
        failedAt: new Date().toISOString(),
      }).catch(() => {});
    });
  }
}

function sanitizeVerification(verification) {
  if (!verification || typeof verification !== 'object') return null;
  const value = { ...verification };
  delete value.rawBody;
  delete value.event;
  return value;
}

export default WebhookProcessor;

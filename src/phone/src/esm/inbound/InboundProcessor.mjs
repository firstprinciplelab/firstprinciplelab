
'use strict';

import { createHash } from 'node:crypto';
import { WebhookVerificationError } from '../errors/PhoneError.mjs';
import { PHONE_EVENTS } from '../events/PhoneEvents.mjs';
import { stableStringify } from '../support/utilities.mjs';
import { InboundMessage } from './InboundMessage.mjs';
import { KeywordRouter } from './KeywordRouter.mjs';

export class MemoryInboundStore {
  constructor(options = {}) { this.maxEntries = Math.max(1, Number(options.maxEntries || 1_000_000)); this.entries = new Map(); }
  async seen(id) { return this.entries.has(String(id)); }
  async put(message) {
    if (this.entries.size >= this.maxEntries && !this.entries.has(message.id)) this.entries.delete(this.entries.keys().next().value);
    this.entries.set(message.id, message.toJSON()); return message;
  }
  async get(id) { return this.entries.get(String(id)) || null; }
  snapshot() { return { type: 'memory', entries: this.entries.size, maxEntries: this.maxEntries }; }
  async close() { this.entries.clear(); }
}

export class InboundProcessor {
  constructor(options = {}) {
    this.registry = options.registry;
    this.events = options.events;
    this.metrics = options.metrics;
    this.logger = options.logger;
    this.requireVerification = options.requireVerification === true;
    this.store = options.store || new MemoryInboundStore(options);
    this.router = options.router || new KeywordRouter(options);
  }
  keyword(...args) { this.router.keyword(...args); return this; }
  prefix(...args) { this.router.prefix(...args); return this; }
  regex(...args) { this.router.regex(...args); return this; }
  fallback(handler) { this.router.fallback(handler); return this; }

  async process(providerName, request, options = {}) {
    const provider = this.registry.get(providerName);
    const verified = await provider.verifyWebhook?.(request);
    if ((options.requireVerification ?? this.requireVerification) && verified !== true) {
      throw new WebhookVerificationError(undefined, { provider: providerName });
    }
    const raw = await provider.parseWebhook?.(request) ?? request?.body ?? request;
    const normalized = typeof provider.normalizeInbound === 'function'
      ? await provider.normalizeInbound(raw, request)
      : this._normalize(providerName, raw);
    const dedupeId = normalized.id || normalized.providerMessageId || createHash('sha256').update(stableStringify({ providerName, normalized })).digest('hex');
    if (await this.store.seen(dedupeId)) {
      this.metrics?.increment?.('inbound_duplicates_total', 1, { provider: providerName });
      return { duplicate: true, verified, id: dedupeId };
    }
    const message = new InboundMessage({ ...normalized, id: dedupeId, provider: providerName, raw });
    await this.store.put(message);
    this.metrics?.increment?.('inbound_total', 1, { provider: providerName });
    await this.events?.dispatch?.(PHONE_EVENTS.INBOUND, { message, provider: providerName });
    const routed = await this.router.dispatch(message, { provider, request });
    return { duplicate: false, verified, message, routed };
  }

  _normalize(provider, raw = {}) {
    return {
      provider,
      providerMessageId: raw.MessageSid || raw.messageId || raw.id || raw.data?.payload?.id || raw.message_uuid || null,
      from: raw.From || raw.from || raw.msisdn || raw.originator || raw.data?.payload?.from?.phone_number || null,
      to: raw.To || raw.to || raw.recipient || raw.data?.payload?.to?.[0]?.phone_number || null,
      body: raw.Body || raw.text || raw.message?.content?.text || raw.data?.payload?.text || '',
      mediaUrls: raw.mediaUrls || raw.media || [],
      receivedAt: raw.timestamp || raw.receivedAt || Date.now(),
      metadata: raw,
    };
  }
  snapshot() { return { requireVerification: this.requireVerification, store: this.store.snapshot?.() || null, router: this.router.snapshot() }; }
  async close() { await this.store.close?.(); }
}

export default InboundProcessor;

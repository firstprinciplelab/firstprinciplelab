"use strict";

const { createHash } = require('node:crypto');
const { WebhookVerificationError } = require('../errors/index.cjs');
const { SignatureVerifier } = require('../webhooks/SignatureVerifier.cjs');
const { serializeForStore } = require('../support/utilities.cjs');
const { InboundMessage } = require('./InboundMessage.cjs');
const { KeywordRouter } = require('./KeywordRouter.cjs');

class MemoryInboundStore {
  constructor(options = {}) {
    this.maxEntries = Math.max(1, Number(options.maxEntries || 1_000_000));
    this.entries = new Map();
  }
  async seen(id) { return this.entries.has(String(id)); }
  async put(message) {
    if (this.entries.size >= this.maxEntries && !this.entries.has(message.id)) {
      this.entries.delete(this.entries.keys().next().value);
    }
    this.entries.set(message.id, message.toJSON());
    return message;
  }
  async get(id) { return this.entries.get(String(id)) || null; }
  snapshot() { return { type: 'memory', entries: this.entries.size, maxEntries: this.maxEntries }; }
  async close() { this.entries.clear(); }
}

class InboundProcessor {
  constructor(options = {}, dependencies = {}) {
    this.options = { enabled: true, requireVerification: false, maxBodyBytes: 1024 * 1024, ...options };
    this.providers = dependencies.providers || new Map();
    this.events = dependencies.events || null;
    this.metrics = dependencies.metrics || null;
    this.logger = dependencies.logger || null;
    this.verifier = dependencies.verifier || new SignatureVerifier();
    this.store = dependencies.store || options.store || new MemoryInboundStore(options);
    this.router = dependencies.router || options.router || new KeywordRouter(options);
  }

  keyword(pattern, handler, options = {}) {
    if (typeof this.router.keyword === 'function') this.router.keyword(pattern, handler, options);
    else this.router.on(pattern, handler);
    return this;
  }
  on(pattern, handler, options = {}) { return this.keyword(pattern, handler, options); }
  prefix(pattern, handler, options = {}) {
    if (typeof this.router.prefix === 'function') this.router.prefix(pattern, handler, options);
    else this.router.on(pattern, handler);
    return this;
  }
  regex(pattern, handler, options = {}) {
    if (typeof this.router.regex === 'function') this.router.regex(pattern, handler, options);
    else this.router.on(String(pattern), handler);
    return this;
  }
  fallback(handler) { this.router.fallback(handler); return this; }

  async process(providerName, request = {}, options = {}) {
    const name = String(providerName || '').trim().toLowerCase();
    const provider = this.providers.get(name);
    if (!provider) throw new WebhookVerificationError(`Unknown inbound phone provider: ${name}`, { code: 'PHONE_INBOUND_PROVIDER_UNKNOWN', status: 404 });

    const rawBody = bodyBuffer(request);
    if (rawBody.length > Number(options.maxBodyBytes || this.options.maxBodyBytes)) {
      throw new WebhookVerificationError('Inbound webhook payload is too large.', { code: 'PHONE_WEBHOOK_TOO_LARGE', status: 413 });
    }

    const providerConfig = { ...(provider.config || {}), ...(options.providerConfig || {}) };
    const requireVerification = options.requireVerification ?? this.options.requireVerification;
    let verified = false;
    try {
      verified = await this.verifier.verify(name, { ...request, rawBody }, { ...providerConfig, requireSignature: requireVerification }, provider);
    } catch (error) {
      this.metrics?.recordWebhookFailure?.({ provider: name, code: error.code });
      throw error;
    }
    if (requireVerification && verified !== true) throw new WebhookVerificationError(undefined, { provider: name });

    const payload = parsePayload(request, rawBody);
    const parsed = typeof provider.parseWebhook === 'function' ? await provider.parseWebhook(payload, request) : payload;
    const normalized = typeof provider.normalizeInbound === 'function'
      ? await provider.normalizeInbound(parsed, request)
      : normalizeInbound(name, parsed, payload);
    const id = normalized.id || normalized.providerMessageId || createHash('sha256').update(stableStringify({ provider: name, normalized })).digest('hex');

    if (await this.store.seen(id)) {
      this.metrics?.increment?.('inbound_duplicates_total', 1, { provider: name });
      this.events?.emitIsolated?.('phone:inbound:duplicate', { provider: name, id });
      return { duplicate: true, verified, id };
    }

    const message = new InboundMessage({ ...normalized, id, provider: name, raw: payload });
    await this.store.put(message);
    this.metrics?.increment?.('inbound_total', 1, { provider: name });
    this.events?.emitIsolated?.('phone:inbound:received', { provider: name, message });
    const routed = await this.router.dispatch(message, { provider, request });
    return { duplicate: false, verified, message, routed };
  }

  snapshot() {
    return {
      enabled: this.options.enabled !== false,
      requireVerification: this.options.requireVerification === true,
      store: this.store.snapshot?.() || null,
      router: this.router.snapshot?.() || null,
    };
  }

  async close() { await this.store.close?.(); }
}

function bodyBuffer(request) {
  if (Buffer.isBuffer(request.rawBody)) return request.rawBody;
  if (request.rawBody instanceof Uint8Array) return Buffer.from(request.rawBody);
  if (typeof request.rawBody === 'string') return Buffer.from(request.rawBody);
  if (typeof request.body === 'string') return Buffer.from(request.body);
  return Buffer.from(JSON.stringify(request.body || {}));
}
function parsePayload(request, rawBody) {
  if (request.body && typeof request.body === 'object' && !Buffer.isBuffer(request.body)) return request.body;
  const text = rawBody.toString('utf8');
  const contentType = String(request.headers?.['content-type'] || '');
  if (contentType.includes('application/x-www-form-urlencoded')) return Object.fromEntries(new URLSearchParams(text));
  try { return JSON.parse(text || '{}'); } catch { return { raw: text }; }
}
function normalizeInbound(provider, parsed = {}, raw = {}) {
  const source = parsed?.raw && typeof parsed.raw === 'object' ? parsed.raw : raw;
  return {
    provider,
    providerMessageId: parsed.providerMessageId || source.MessageSid || source.messageId || source.id || source.data?.payload?.id || source.message_uuid || null,
    from: parsed.from || source.From || source.from || source.msisdn || source.originator || source.data?.payload?.from?.phone_number || null,
    to: parsed.to || source.To || source.to || source.recipient || source.data?.payload?.to?.[0]?.phone_number || null,
    body: source.Body || source.text || source.message?.content?.text || source.data?.payload?.text || source.body || '',
    mediaUrls: source.mediaUrls || source.media || [],
    receivedAt: source.timestamp || source.receivedAt || Date.now(),
    metadata: serializeForStore(source),
  };
}
function stableStringify(value) {
  if (value == null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}

module.exports = { InboundProcessor, InboundMessage, MemoryInboundStore };

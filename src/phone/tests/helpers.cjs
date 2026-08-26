'use strict';

const { ProviderError } = require('../src/errors/index.cjs');

class RecordingProvider {
  constructor(options = {}) {
    this.name = options.name || 'recording';
    this.calls = [];
    this.failures = Array.isArray(options.failures) ? [...options.failures] : [];
    this.delayMs = Number(options.delayMs || 0);
    this.rawFactory = options.rawFactory || ((message, index) => ({ id: `${this.name}-${index}`, status: 'accepted', to: message.to }));
    this._capabilities = new Set(options.capabilities || ['sms', 'mms', 'unicode', 'status-callback', 'client-reference', 'idempotency']);
  }
  capabilities() { return new Set(this._capabilities); }
  supports(value) { return this._capabilities.has(value); }
  failNext(error = new ProviderError(`${this.name} failed`, { provider: this.name, retryable: true, status: 503 })) { this.failures.push(error); return this; }
  async send(message, context = {}) {
    this.calls.push({ message, context, at: Date.now() });
    if (this.delayMs) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    if (this.failures.length) throw this.failures.shift();
    const raw = this.rawFactory(message, this.calls.length);
    return {
      ok: true,
      status: 'accepted',
      provider: this.name,
      providerMessageId: raw.id || raw.sid || null,
      messageId: message.id,
      to: message.to,
      raw,
    };
  }
  async close() {}
}

class LegacyRecordingProvider {
  constructor(options = {}) {
    this.name = options.name || 'legacy';
    this.calls = [];
    this.failures = Array.isArray(options.failures) ? [...options.failures] : [];
  }
  capabilities() { return ['sms', 'mms', 'unicode', 'idempotency']; }
  async sendSMS(to, message, options = {}) {
    this.calls.push({ to, message, options });
    if (this.failures.length) throw this.failures.shift();
    return { sid: `${this.name}-${this.calls.length}`, to, body: message };
  }
}

function phoneOptions(providers, options = {}) {
  const entries = Array.isArray(providers) ? providers : [providers];
  const defaultProvider = options.defaultProvider || entries[0].name;
  return {
    profile: options.profile || 'v1',
    defaultProvider,
    fallbackProviders: options.fallbackProviders || entries.slice(1).map((provider) => provider.name),
    providers: Object.fromEntries(entries.map((provider) => [provider.name, {}])),
    customProviders: Object.fromEntries(entries.map((provider) => [provider.name, provider])),
    retryOptions: { attempts: 1, delay: 0, maxDelayMs: 0, ...(options.retryOptions || {}) },
    rateLimit: { limit: 100_000, interval: 1_000, maxQueue: 100_000, ...(options.rateLimit || {}) },
    security: {
      strictPhoneNumbers: false,
      maxMessageBytes: 64 * 1024,
      maxSegments: 100,
      maxMedia: 10,
      maxMediaUrlBytes: 4096,
      allowedMediaProtocols: ['https:', 'http:'],
      allowHttpMediaInDevelopment: true,
      blockPrivateMediaHosts: false,
      ...(options.security || {}),
    },
    webhooks: { requireSignature: false, ...(options.webhooks || {}) },
    verification: { secret: 'test-phone-verification-secret', ...(options.verification || {}) },
    observability: { enabled: true, historyLimit: 100, redact: true, ...(options.observability || {}) },
    logger: options.logger || { log() {}, info() {}, warn() {}, error() {}, debug() {}, child() { return this; } },
    ...options,
  };
}

module.exports = { RecordingProvider, LegacyRecordingProvider, phoneOptions };

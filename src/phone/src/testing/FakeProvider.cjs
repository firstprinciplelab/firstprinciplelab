"use strict";

const { MessageResult } = require('../message/MessageResult.cjs');
const { ProviderError } = require('../errors/index.cjs');

class FakeProvider {
  constructor(options = {}) {
    this.name = options.name || 'fake';
    this.sent = [];
    this.failures = [];
    this.handler = options.handler || null;
    this._capabilities = new Set(options.capabilities || ['sms', 'mms', 'unicode', 'status-callback', 'client-reference', 'idempotency']);
    this.sequence = 0;
  }

  capabilities() { return new Set(this._capabilities); }
  supports(value) { return this._capabilities.has(value); }
  failNext(error = new ProviderError('Fake provider failure.', { provider: this.name, retryable: true })) { this.failures.push(error); return this; }
  respondWith(handler) { this.handler = handler; return this; }
  reset() { this.sent.length = 0; this.failures.length = 0; return this; }

  async send(message, context = {}) {
    const record = { message, context, at: Date.now() };
    this.sent.push(record);
    if (this.failures.length) throw this.failures.shift();
    if (this.handler) {
      const value = await this.handler(message, context, this);
      if (value instanceof Error) throw value;
      if (value instanceof MessageResult) return value;
      if (value !== undefined) return new MessageResult({ ok: true, status: 'accepted', messageId: message.id, provider: this.name, providerMessageId: value?.id || `fake-${++this.sequence}`, to: message.to, raw: value, durationMs: 0, segments: message.encoding.segments, encoding: message.encoding.encoding });
    }
    const raw = { id: `fake-${++this.sequence}`, status: 'accepted' };
    return new MessageResult({ ok: true, status: 'accepted', messageId: message.id, provider: this.name, providerMessageId: raw.id, to: message.to, raw, durationMs: 0, segments: message.encoding.segments, encoding: message.encoding.encoding });
  }

  async sendSMS(to, message, options = {}) {
    const { PhoneMessage } = require('../message/PhoneMessage.cjs');
    const result = await this.send(new PhoneMessage({ to, message, ...options }, { strictPhoneNumbers: false, security: { maxMessageBytes: 64 * 1024, maxSegments: 100, maxMedia: 10, allowedMediaProtocols: ['https:', 'http:'], allowHttpMediaInDevelopment: true, blockPrivateMediaHosts: false } }));
    return result.raw;
  }
}

module.exports = { FakeProvider };

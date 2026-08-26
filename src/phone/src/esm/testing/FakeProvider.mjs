
'use strict';

import { MessageResult, DELIVERY_STATUS } from '../message/MessageResult.mjs';
import { ProviderError } from '../errors/PhoneError.mjs';

export class FakeProvider {
  static providerName = 'fake';
  constructor(config = {}) {
    this.name = config.name || 'fake';
    this.sent = [];
    this.receipts = [];
    this.failures = [...(config.failures || [])];
    this.delayMs = Number(config.delayMs || 0);
    this.capabilitySet = new Set(config.capabilities || ['sms', 'mms', 'unicode', 'receipts', 'inbound', 'idempotency']);
    this.resultFactory = config.resultFactory || null;
  }
  capabilities() { return new Set(this.capabilitySet); }
  supports(value) { return this.capabilitySet.has(value); }
  failNext(error = new ProviderError('Fake provider failure', { provider: this.name, retryable: true })) { this.failures.push(error); return this; }
  async send(message, context = {}) {
    if (this.delayMs) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    if (this.failures.length) throw this.failures.shift();
    this.sent.push({ message, context, at: Date.now() });
    if (this.resultFactory) return this.resultFactory(message, context);
    const raw = { id: `fake_${message.id}_${this.sent.length}`, status: 'accepted' };
    return new MessageResult({ messageId: message.id, providerMessageId: raw.id, provider: this.name, status: DELIVERY_STATUS.ACCEPTED, raw, segments: message.segments, encoding: message.encoding });
  }
  async sendSMS(to, message, options = {}) { return (await this.send({ id: `legacy_${Date.now()}`, to: [to], body: message, mediaUrls: options.mediaUrls || [], isUnicode: options.isUnicode, segments: 1, encoding: options.isUnicode ? 'ucs2' : 'gsm7' }, options)).raw; }
  reset() { this.sent.length = 0; this.receipts.length = 0; this.failures.length = 0; }
  async health() { return { provider: this.name, ok: true, configured: true, fake: true, capabilities: [...this.capabilitySet] }; }
}

export default FakeProvider;

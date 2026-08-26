
'use strict';

import { MessageResult, DELIVERY_STATUS } from '../message/MessageResult.mjs';
import { ProviderError } from '../errors/PhoneError.mjs';

export class LegacyProviderAdapter {
  constructor(name, provider, options = {}) {
    if (!provider || typeof provider.sendSMS !== 'function') throw new ProviderError(`Custom provider "${name}" must expose send() or sendSMS()`, { provider: name, status: 500 });
    this.name = String(name).toLowerCase();
    this.provider = provider;
    this.capabilitySet = new Set(options.capabilities || provider.capabilities?.() || ['sms']);
  }
  capabilities() { return new Set(this.capabilitySet); }
  supports(capability) { return this.capabilitySet.has(capability); }
  async send(message, context = {}) {
    const raw = await this.provider.sendSMS(message.to[0], message.body, {
      isUnicode: message.isUnicode, mediaUrls: message.mediaUrls, callbackUrl: message.callbackUrl,
      idempotencyKey: message.idempotencyKey, clientReference: message.clientReference,
      signal: context.signal, ...message.providerOptions?.[this.name],
    });
    return new MessageResult({ messageId: message.id, providerMessageId: raw?.id || raw?.sid || null, provider: this.name, status: DELIVERY_STATUS.ACCEPTED, raw, segments: message.segments, encoding: message.encoding });
  }
  sendSMS(...args) { return this.provider.sendSMS(...args); }
  async verifyWebhook(request) { return typeof this.provider.verifyWebhook === 'function' ? this.provider.verifyWebhook(request) : false; }
  async parseWebhook(request) { return typeof this.provider.parseWebhook === 'function' ? this.provider.parseWebhook(request) : request?.body || request; }
  async health() { return typeof this.provider.health === 'function' ? this.provider.health() : { provider: this.name, configured: true, legacy: true }; }
  async close() { return this.provider.close?.(); }
}

export default LegacyProviderAdapter;

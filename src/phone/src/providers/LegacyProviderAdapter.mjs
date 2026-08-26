'use strict';

import { MessageResult } from '../message/MessageResult.mjs';
import { ProviderError } from '../errors/index.mjs';

export class LegacyProviderAdapter {
  constructor(name, provider, options = {}) {
    if (!provider || typeof provider.sendSMS !== 'function') throw new TypeError(`Legacy provider ${name} must expose sendSMS()`);
    this.name = String(name).toLowerCase();
    this.provider = provider;
    this.options = options;
  }
  capabilities() { return new Set(this.provider.capabilities?.() || this.options.capabilities || ['sms', 'unicode', 'delivery-receipts']); }
  supports(capability) { return this.capabilities().has(capability); }
  async send(message, context = {}) {
    try {
      const raw = await this.provider.sendSMS(Array.isArray(message.to) ? message.to[0] : message.to, message.body, {
        isUnicode: message.encoding === 'ucs-2', mediaUrls: message.mediaUrls, callbackUrl: message.callbackUrl,
        providerOptions: message.providerOptions, signal: context.signal,
      });
      if (raw instanceof MessageResult) return raw;
      return new MessageResult({ id: message.id, provider: this.name, status: 'accepted', accepted: true, to: message.to, from: message.from, segments: message.segments, encoding: message.encoding, raw });
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      throw new ProviderError(error?.message || `Legacy provider ${this.name} failed`, { code: error?.code || 'PHONE_LEGACY_PROVIDER_ERROR', provider: this.name, retryable: error?.retryable !== false, ambiguous: error?.ambiguous === true, cause: error });
    }
  }
  async verifyWebhook(request) { return typeof this.provider.verifyWebhook === 'function' ? !!(await this.provider.verifyWebhook(request)) : true; }
  parseWebhook(request) { return typeof this.provider.parseWebhook === 'function' ? this.provider.parseWebhook(request) : request?.body || request; }
  async health() { return typeof this.provider.health === 'function' ? this.provider.health() : { provider: this.name, configured: true, legacy: true }; }
  close() { return this.provider.close?.(); }
}

export default LegacyProviderAdapter;

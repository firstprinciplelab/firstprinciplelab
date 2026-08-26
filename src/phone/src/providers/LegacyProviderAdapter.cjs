"use strict";

const { MessageResult } = require('../message/MessageResult.cjs');

class LegacyProviderAdapter {
  constructor(name, provider, options = {}) {
    this.name = name;
    this.provider = provider;
    const supplied = typeof options.capabilities === 'function'
      ? options.capabilities.call(provider)
      : options.capabilities;
    const discovered = typeof provider.capabilities === 'function'
      ? provider.capabilities()
      : provider.capabilities;
    this._capabilities = new Set(supplied || discovered || ['sms']);
  }
  capabilities() { return new Set(this._capabilities); }
  supports(value) { return this._capabilities.has(value); }
  async send(message, context = {}) {
    const started = Date.now();
    const raw = await this.provider.sendSMS(message.to, message.text, {
      isUnicode: message.isUnicode,
      mediaUrls: message.mediaUrls,
      callbackUrl: message.callbackUrl,
      clientReference: message.clientReference,
      signal: context.signal || message.signal,
      timeoutMs: context.timeoutMs || message.timeoutMs,
      ...message.providerOptions,
    });
    return new MessageResult({
      ok: true,
      status: 'accepted',
      messageId: message.id,
      provider: this.name,
      providerMessageId: raw?.sid || raw?.id || raw?.messageId || raw?.['message_uuid'] || null,
      to: message.to,
      from: message.from || null,
      durationMs: Date.now() - started,
      segments: message.encoding.segments,
      encoding: message.encoding.encoding,
      raw,
    });
  }
  async health() { return this.provider.health?.() || { provider: this.name, configured: true, healthy: true, capabilities: Array.from(this._capabilities) }; }
  async close() { return this.provider.close?.(); }
}

module.exports = { LegacyProviderAdapter };

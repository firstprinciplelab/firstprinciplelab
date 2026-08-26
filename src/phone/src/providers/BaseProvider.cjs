"use strict";

const { MessageResult } = require('../message/MessageResult.cjs');
const { PhoneMessage } = require('../message/PhoneMessage.cjs');
const { ProviderError } = require('../errors/index.cjs');

class BaseProvider {
  constructor(config = {}, context = {}) {
    this.config = config;
    this.name = context.name || this.constructor.providerName || this.constructor.name.replace(/Provider$/, '').toLowerCase();
    this.logger = context.logger || console;
    this.transport = context.transport;
    this._capabilities = new Set(this.constructor.capabilities || ['sms']);
  }

  capabilities() { return new Set(this._capabilities); }
  supports(capability) { return this._capabilities.has(capability); }

  async sendSMS(to, message, options = {}) {
    const normalized = new PhoneMessage({ to, message, ...options }, { strictPhoneNumbers: false, security: { maxMessageBytes: 64 * 1024, maxSegments: 100, maxMedia: 10, allowedMediaProtocols: ['https:', 'http:'], allowHttpMediaInDevelopment: true, blockPrivateMediaHosts: false } });
    const result = await this.send(normalized, options);
    return result instanceof MessageResult ? result.raw : result;
  }

  result(message, response, data = {}) {
    return new MessageResult({
      ok: true,
      status: data.status || 'accepted',
      messageId: message.id,
      provider: this.name,
      providerMessageId: data.providerMessageId || null,
      to: message.to,
      from: message.from || this.config.fromNumber || null,
      durationMs: response.durationMs,
      segments: message.encoding.segments,
      encoding: message.encoding.encoding,
      raw: data.raw ?? response.json ?? response.text,
      metadata: data.metadata || null,
    });
  }

  providerError(message, response, data = {}) {
    return new ProviderError(data.message || `${this.name} rejected the message.`, {
      provider: this.name,
      status: data.status || response.statusCode || 502,
      providerCode: data.providerCode || null,
      requestId: response.requestId || null,
      retryable: data.retryable === true || response.statusCode === 429 || response.statusCode >= 500,
      ambiguous: data.ambiguous === true,
      details: {
        statusCode: response.statusCode,
        response: truncate(response.text),
        messageId: message.id,
      },
    });
  }

  async health() { return { provider: this.name, configured: true, healthy: true, capabilities: Array.from(this._capabilities) }; }
  async close() {}
}

function truncate(value, max = 2048) {
  const text = String(value || '');
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

module.exports = { BaseProvider };

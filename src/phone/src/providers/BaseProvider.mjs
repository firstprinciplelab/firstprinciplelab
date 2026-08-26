'use strict';

import { createId } from '../support/utilities.mjs';
import { HttpTransport } from '../transport/HttpTransport.mjs';
import { MessageResult } from '../message/MessageResult.mjs';
import { PhoneConfigurationError, ProviderError, WebhookVerificationError } from '../errors/index.mjs';

export class BaseProvider {
  static providerName = 'base';
  static aliases = [];
  static requiredConfig = [];
  static providerCapabilities = ['sms'];

  constructor(config = {}, context = {}) {
    this.name = this.constructor.providerName;
    this.config = config || {};
    this.transport = context.transport || config.transport || new HttpTransport(context.transportOptions || config.transportOptions || {});
    this.logger = context.logger || config.logger || null;
    this.metrics = context.metrics || null;
    this.validateConfig(this.config);
  }

  validateConfig(config) {
    for (const field of this.constructor.requiredConfig || []) {
      if (config[field] == null || config[field] === '') throw new PhoneConfigurationError(`${this.name} configuration requires ${field}`, { code: 'PHONE_PROVIDER_CONFIG_MISSING', details: { provider: this.name, field } });
    }
    return true;
  }
  capabilities() { return new Set(this.constructor.providerCapabilities || ['sms']); }
  supports(capability) { return this.capabilities().has(capability); }
  async send() { throw new ProviderError(`Provider ${this.name} does not implement send()`); }
  async sendSMS(to, message, options = {}) {
    const result = await this.send({ id: createId('direct'), to, body: message, message, mediaUrls: options.mediaUrls || [], encoding: options.isUnicode ? 'ucs-2' : null, segments: 1, callbackUrl: options.callbackUrl, providerOptions: options.providerOptions || {} }, options);
    return result?.raw ?? result;
  }
  result(message, raw, data = {}) {
    return new MessageResult({
      id: message.id,
      messageId: data.messageId || data.providerRequestId || null,
      provider: this.name,
      status: data.status || 'accepted',
      accepted: data.accepted !== false,
      to: Array.isArray(message.to) ? message.to[0] : message.to,
      from: message.from || this.config.fromNumber || null,
      segments: message.segments || 1,
      encoding: message.encoding || null,
      providerRequestId: data.providerRequestId || data.messageId || null,
      cost: data.cost || null,
      currency: data.currency || null,
      raw,
      metadata: data.metadata || {},
    });
  }
  ensureSuccess(response) {
    if (response.ok()) return response;
    const retryAfter = Number(response.header('retry-after')) || null;
    throw new ProviderError(`${this.name} rejected the message with HTTP ${response.statusCode}`, {
      code: 'PHONE_PROVIDER_HTTP_ERROR', provider: this.name, status: response.statusCode,
      retryable: response.statusCode === 408 || response.statusCode === 429 || response.statusCode >= 500,
      details: { statusCode: response.statusCode, retryAfter, body: response.body },
    });
  }
  async verifyWebhook(request) {
    if (typeof this.config.verifyWebhook === 'function') return !!(await this.config.verifyWebhook(request));
    if (this.config.webhook?.verificationRequired === true) throw new WebhookVerificationError(`No webhook verifier is configured for ${this.name}`, { provider: this.name });
    return true;
  }
  parseWebhook(request) { return request?.body || request || {}; }
  async health() { return { provider: this.name, configured: true, capabilities: Array.from(this.capabilities()) }; }
  close() { return undefined; }
}

export default BaseProvider;


'use strict';

import { MessageResult, DELIVERY_STATUS } from '../message/MessageResult.mjs';
import { ProviderError } from '../errors/PhoneError.mjs';
import { SignatureVerifier, ReplayGuard, requestHeader, requestRawBody } from '../webhooks/SignatureVerifier.mjs';

export class BaseProvider {
  static providerName = 'base';
  static aliases = [];
  static requiredConfig = [];
  static capabilitySet = Object.freeze(['sms']);

  constructor(config = {}, context = {}) {
    this.name = this.constructor.providerName;
    this.config = { ...config };
    this.logger = context.logger || null;
    this.transport = context.transport;
    this.metrics = context.metrics || null;
    this.replayGuard = new ReplayGuard(this.config.webhookReplay || {});
    this.validateConfig(this.config);
  }

  validateConfig(config) {
    for (const field of this.constructor.requiredConfig || []) {
      if (config[field] == null || config[field] === '') throw new ProviderError(`${this.name} configuration requires ${field}`, { code: 'PHONE_PROVIDER_CONFIGURATION_ERROR', provider: this.name, status: 500 });
    }
    return true;
  }

  capabilities() { return new Set(this.constructor.capabilitySet || ['sms']); }
  supports(capability) { return this.capabilities().has(capability); }

  async send(message, context = {}) {
    if (!this.transport) throw new ProviderError(`Provider "${this.name}" has no HTTP transport`, { provider: this.name, code: 'PHONE_TRANSPORT_MISSING', status: 500 });
    const request = await this.buildRequest(message, context);
    const response = await this.transport.request(request, { signal: context.signal, timeoutMs: context.timeoutMs });
    if (!response.ok) throw this.createHttpError(response, message);
    return await this.parseResponse(response, message, context);
  }

  async sendSMS(to, body, options = {}) {
    const message = {
      id: options.id || null, to: [String(to)], body: String(body), from: options.from || null,
      mediaUrls: options.mediaUrls || [], isUnicode: options.isUnicode === true,
      callbackUrl: options.callbackUrl || options.statusCallback || null,
      clientReference: options.clientReference || options.idempotencyKey || null,
      providerOptions: options.providerOptions || {}, segments: options.segments || 1,
      encoding: options.encoding || (options.isUnicode ? 'ucs2' : 'gsm7'),
    };
    const result = await this.send(message, options);
    return result.raw;
  }

  buildRequest() { throw new ProviderError(`Provider "${this.name}" does not implement buildRequest()`, { provider: this.name, status: 500 }); }

  async parseResponse(response, message) {
    const raw = response.json(response.text());
    return new MessageResult({
      messageId: message.id,
      providerMessageId: this.extractMessageId(raw),
      provider: this.name,
      status: DELIVERY_STATUS.ACCEPTED,
      raw,
      segments: message.segments,
      encoding: message.encoding,
      metadata: { statusCode: response.statusCode, durationMs: response.durationMs },
    });
  }

  extractMessageId(raw) {
    return raw?.sid || raw?.id || raw?.message_uuid?.[0] || raw?.messageUuid || raw?.messageId || raw?.data?.id || raw?.messages?.[0]?.messageId || null;
  }

  createHttpError(response) {
    const parsed = response.json(null);
    const providerCode = parsed?.code || parsed?.errorCode || parsed?.errors?.[0]?.code || parsed?.messages?.[0]?.status || null;
    const requestId = response.headers['x-request-id'] || response.headers['twilio-request-id'] || response.headers['telnyx-request-id'] || null;
    const retryable = response.statusCode === 408 || response.statusCode === 425 || response.statusCode === 429 || response.statusCode >= 500;
    const message = parsed?.message || parsed?.error?.message || parsed?.errors?.[0]?.detail || response.text() || `${this.name} returned HTTP ${response.statusCode}`;
    return new ProviderError(`${this.name} error (${response.statusCode}): ${message}`, {
      provider: this.name, providerCode, requestId, retryable, retryAfterMs: response.retryAfterMs,
      status: response.statusCode >= 400 && response.statusCode < 500 ? response.statusCode : 502,
      details: { statusCode: response.statusCode },
    });
  }

  async verifyWebhook(request) {
    if (typeof this.config.webhookVerifier === 'function') return this.config.webhookVerifier(request, this);
    if (!this.config.webhookSecret) return false;
    const signature = requestHeader(request, this.config.signatureHeader || 'x-phone-signature');
    const timestamp = requestHeader(request, this.config.timestampHeader || 'x-phone-timestamp');
    const rawBody = requestRawBody(request);
    const verified = SignatureVerifier.hmac({
      algorithm: this.config.signatureAlgorithm || 'sha256',
      secret: this.config.webhookSecret,
      payload: rawBody,
      signature,
      signatureEncoding: this.config.signatureEncoding || 'hex',
    });
    if (!verified) return false;
    return timestamp ? this.replayGuard.check({ signature, timestamp, payload: rawBody }) : true;
  }
  async parseWebhook(request) { return request?.body ?? request; }
  async normalizeReceipt(raw = {}) {
    return {
      provider: this.name,
      providerMessageId: raw.messageId || raw.id || raw.sid || null,
      messageId: raw.clientReference || null,
      status: raw.status || raw.messageStatus || 'accepted',
      receiptId: raw.eventId || raw.receiptId || null,
      metadata: raw,
    };
  }
  async normalizeInbound(raw = {}) {
    return {
      provider: this.name,
      providerMessageId: raw.messageId || raw.id || raw.sid || null,
      from: raw.from || null,
      to: raw.to || null,
      body: raw.body || raw.text || '',
      mediaUrls: raw.mediaUrls || raw.media || [],
      receivedAt: raw.timestamp || Date.now(),
      metadata: raw,
    };
  }
  async health() { return { provider: this.name, configured: true, capabilities: [...this.capabilities()] }; }
  async close() {}
}

export default BaseProvider;

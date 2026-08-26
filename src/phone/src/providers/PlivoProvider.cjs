"use strict";

const { BaseProvider } = require('./BaseProvider.cjs');

class PlivoProvider extends BaseProvider {
  static providerName = 'plivo';
  static capabilities = ['sms', 'mms', 'unicode', 'status-callback'];

  constructor(config = {}, context = {}) {
    super(config, { ...context, name: 'plivo' });
    for (const key of ['authId', 'authToken', 'fromNumber']) if (!config[key]) throw new Error(`Plivo configuration requires ${key}.`);
  }

  async send(message, context = {}) {
    const payload = { src: message.from || this.config.fromNumber, dst: message.to, text: message.text };
    if (message.mediaUrls.length) payload.media_urls = message.mediaUrls;
    if (message.callbackUrl) payload.url = message.callbackUrl;
    const response = await this.transport.request({
      url: `https://${this.config.host || 'api.plivo.com'}/v1/Account/${encodeURIComponent(this.config.authId)}/Message/`,
      method: 'POST',
      auth: `${this.config.authId}:${this.config.authToken}`,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      timeoutMs: context.timeoutMs || message.timeoutMs,
      signal: context.signal || message.signal,
    });
    if (response.statusCode < 200 || response.statusCode >= 300) throw this.providerError(message, response, { providerCode: response.json?.error_code, message: response.json?.error || `Plivo error (${response.statusCode}).` });
    const id = Array.isArray(response.json?.message_uuid) ? response.json.message_uuid[0] : response.json?.message_uuid;
    return this.result(message, response, { providerMessageId: id });
  }

  parseWebhook(payload = {}) {
    const status = String(payload.Status || payload.MessageStatus || '').toLowerCase();
    return {
      eventId: payload.MessageUUID ? `${payload.MessageUUID}:${status}` : null,
      providerMessageId: payload.MessageUUID || null,
      status: status === 'delivered' ? 'delivered' : ['failed', 'undelivered', 'rejected', 'expired'].includes(status) ? 'failed' : status || 'unknown',
      errorCode: payload.ErrorCode || null,
      raw: payload,
    };
  }
}

module.exports = { PlivoProvider };

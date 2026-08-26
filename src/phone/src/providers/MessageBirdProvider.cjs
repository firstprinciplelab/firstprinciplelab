"use strict";

const { BaseProvider } = require('./BaseProvider.cjs');

class MessageBirdProvider extends BaseProvider {
  static providerName = 'messagebird';
  static capabilities = ['sms', 'unicode', 'status-callback', 'client-reference'];

  constructor(config = {}, context = {}) {
    super(config, { ...context, name: 'messagebird' });
    for (const key of ['accessKey', 'fromNumber']) if (!config[key]) throw new Error(`MessageBird configuration requires ${key}.`);
  }

  async send(message, context = {}) {
    const params = new URLSearchParams();
    params.set('originator', message.from || this.config.fromNumber);
    params.set('recipients', message.to);
    params.set('body', message.text);
    if (message.callbackUrl) params.set('reportUrl', message.callbackUrl);
    if (message.clientReference) params.set('reference', message.clientReference);
    const response = await this.transport.request({
      url: `https://${this.config.host || 'rest.messagebird.com'}/messages`,
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `AccessKey ${this.config.accessKey}` },
      body: params.toString(),
      timeoutMs: context.timeoutMs || message.timeoutMs,
      signal: context.signal || message.signal,
    });
    if (response.statusCode < 200 || response.statusCode >= 300) throw this.providerError(message, response, { providerCode: response.json?.errors?.[0]?.code, message: response.json?.errors?.[0]?.description || `MessageBird error (${response.statusCode}).` });
    return this.result(message, response, { providerMessageId: response.json?.id });
  }

  parseWebhook(payload = {}) {
    const status = String(payload.status || '').toLowerCase();
    return {
      eventId: payload.id ? `${payload.id}:${status}` : null,
      providerMessageId: payload.id || payload.messageId || null,
      status: status === 'delivered' ? 'delivered' : ['delivery_failed', 'expired', 'rejected'].includes(status) ? 'failed' : status === 'sent' ? 'sent' : 'unknown',
      errorCode: payload.statusErrorCode || null,
      raw: payload,
    };
  }
}

module.exports = { MessageBirdProvider };

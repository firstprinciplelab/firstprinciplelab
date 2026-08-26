"use strict";

const { BaseProvider } = require('./BaseProvider.cjs');

class VonageProvider extends BaseProvider {
  static providerName = 'vonage';
  static capabilities = ['sms', 'unicode', 'status-callback', 'client-reference'];

  constructor(config = {}, context = {}) {
    super(config, { ...context, name: 'vonage' });
    for (const key of ['apiKey', 'apiSecret', 'fromNumber']) if (!config[key]) throw new Error(`Vonage configuration requires ${key}.`);
  }

  async send(message, context = {}) {
    const params = new URLSearchParams({
      api_key: this.config.apiKey,
      api_secret: this.config.apiSecret,
      to: message.to,
      from: message.from || this.config.fromNumber,
      text: message.text,
    });
    if (message.isUnicode) params.set('type', 'unicode');
    if (message.clientReference) params.set('client-ref', message.clientReference);
    if (message.callbackUrl) params.set('callback', message.callbackUrl);
    const response = await this.transport.request({
      url: this.config.endpoint || 'https://rest.nexmo.com/sms/json',
      method: this.config.method || 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
      timeoutMs: context.timeoutMs || message.timeoutMs,
      signal: context.signal || message.signal,
    });
    if (response.statusCode < 200 || response.statusCode >= 300) throw this.providerError(message, response, { message: `Vonage error (${response.statusCode}).` });
    const item = response.json?.messages?.[0];
    if (item && String(item.status) !== '0') throw this.providerError(message, response, { providerCode: item.status, message: item['error-text'] || 'Vonage rejected the message.', retryable: ['1', '5', '6', '9', '12', '14', '15', '19', '20'].includes(String(item.status)) });
    return this.result(message, response, { providerMessageId: item?.['message-id'], metadata: { remainingBalance: item?.['remaining-balance'], messagePrice: item?.['message-price'] } });
  }

  parseWebhook(payload = {}) {
    const status = String(payload.status || '').toLowerCase();
    return {
      eventId: payload.messageId ? `${payload.messageId}:${status || 'unknown'}` : null,
      providerMessageId: payload.messageId || payload['message-id'] || null,
      status: ['delivered'].includes(status) ? 'delivered' : ['failed', 'rejected', 'expired', 'undeliverable'].includes(status) ? 'failed' : status || 'unknown',
      errorCode: payload.errCode || payload['err-code'] || null,
      to: payload.msisdn || payload.to || null,
      raw: payload,
    };
  }
}

module.exports = { VonageProvider };

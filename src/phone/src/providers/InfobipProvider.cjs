"use strict";

const { BaseProvider } = require('./BaseProvider.cjs');

class InfobipProvider extends BaseProvider {
  static providerName = 'infobip';
  static capabilities = ['sms', 'unicode', 'status-callback'];

  constructor(config = {}, context = {}) {
    super(config, { ...context, name: 'infobip' });
    for (const key of ['apiKey', 'baseUrl', 'fromNumber']) if (!config[key]) throw new Error(`Infobip configuration requires ${key}.`);
  }

  async send(message, context = {}) {
    const base = /^https?:\/\//i.test(this.config.baseUrl) ? this.config.baseUrl : `https://${this.config.baseUrl}`;
    const payload = { messages: [{ from: message.from || this.config.fromNumber, destinations: [{ to: message.to }], text: message.text }] };
    if (message.callbackUrl) payload.messages[0].notifyUrl = message.callbackUrl;
    const response = await this.transport.request({
      url: `${base.replace(/\/$/, '')}/sms/2/text/advanced`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `App ${this.config.apiKey}` },
      body: JSON.stringify(payload),
      timeoutMs: context.timeoutMs || message.timeoutMs,
      signal: context.signal || message.signal,
    });
    if (response.statusCode < 200 || response.statusCode >= 300) throw this.providerError(message, response, { providerCode: response.json?.requestError?.serviceException?.messageId, message: response.json?.requestError?.serviceException?.text || `Infobip error (${response.statusCode}).` });
    const item = response.json?.messages?.[0];
    const group = String(item?.status?.groupName || '').toUpperCase();
    if (group.includes('REJECT') || group.includes('UNDELIVERABLE')) throw this.providerError(message, response, { providerCode: item?.status?.id, message: item?.status?.description || 'Infobip rejected the message.' });
    return this.result(message, response, { providerMessageId: item?.messageId, status: group.includes('PENDING') ? 'queued' : 'accepted' });
  }

  parseWebhook(payload = {}) {
    const item = payload.results?.[0] || payload;
    const group = String(item.status?.groupName || item.status?.name || '').toUpperCase();
    return {
      eventId: item.messageId ? `${item.messageId}:${item.status?.id || group}` : null,
      providerMessageId: item.messageId || null,
      status: group.includes('DELIVERED') ? 'delivered' : group.includes('REJECT') || group.includes('UNDELIVERABLE') || group.includes('EXPIRED') ? 'failed' : group.includes('PENDING') ? 'sent' : 'unknown',
      errorCode: item.error?.id || item.status?.id || null,
      raw: payload,
    };
  }
}

module.exports = { InfobipProvider };

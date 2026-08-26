"use strict";

const { BaseProvider } = require('./BaseProvider.cjs');

class TelnyxProvider extends BaseProvider {
  static providerName = 'telnyx';
  static capabilities = ['sms', 'mms', 'unicode', 'status-callback', 'client-reference'];

  constructor(config = {}, context = {}) {
    super(config, { ...context, name: 'telnyx' });
    for (const key of ['apiKey', 'fromNumber']) if (!config[key]) throw new Error(`Telnyx configuration requires ${key}.`);
  }

  async send(message, context = {}) {
    const payload = { from: message.from || this.config.fromNumber, to: message.to, text: message.text };
    if (message.mediaUrls.length) payload.media_urls = message.mediaUrls;
    if (message.callbackUrl) payload.webhook_url = message.callbackUrl;
    if (message.clientReference) payload.client_state = Buffer.from(message.clientReference).toString('base64');
    const response = await this.transport.request({
      url: `https://${this.config.host || 'api.telnyx.com'}/v2/messages`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.config.apiKey}` },
      body: JSON.stringify(payload),
      timeoutMs: context.timeoutMs || message.timeoutMs,
      signal: context.signal || message.signal,
    });
    if (response.statusCode < 200 || response.statusCode >= 300) throw this.providerError(message, response, { providerCode: response.json?.errors?.[0]?.code, message: response.json?.errors?.[0]?.detail || `Telnyx error (${response.statusCode}).` });
    return this.result(message, response, { providerMessageId: response.json?.data?.id, status: response.json?.data?.to?.[0]?.status || 'accepted' });
  }

  parseWebhook(payload = {}) {
    const data = payload.data?.payload || payload.data || payload;
    const eventType = String(payload.data?.event_type || payload.event_type || '').toLowerCase();
    const status = String(data.to?.[0]?.status || data.status || eventType).toLowerCase();
    return {
      eventId: payload.data?.id || payload.id || `${data.id || 'telnyx'}:${status}`,
      providerMessageId: data.id || null,
      status: status.includes('delivered') ? 'delivered' : status.includes('failed') || status.includes('delivery_failed') ? 'failed' : status.includes('sent') ? 'sent' : 'unknown',
      errorCode: data.errors?.[0]?.code || null,
      raw: payload,
    };
  }
}

module.exports = { TelnyxProvider };

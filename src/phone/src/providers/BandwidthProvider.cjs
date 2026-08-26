"use strict";

const { BaseProvider } = require('./BaseProvider.cjs');

class BandwidthProvider extends BaseProvider {
  static providerName = 'bandwidth';
  static capabilities = ['sms', 'mms', 'unicode', 'status-callback', 'client-reference'];

  constructor(config = {}, context = {}) {
    super(config, { ...context, name: 'bandwidth' });
    for (const key of ['apiToken', 'apiSecret', 'userId', 'fromNumber']) if (!config[key]) throw new Error(`Bandwidth configuration requires ${key}.`);
  }

  async send(message, context = {}) {
    const payload = {
      from: message.from || this.config.fromNumber,
      to: [message.to],
      text: message.text,
    };
    if (message.mediaUrls.length) payload.media = message.mediaUrls;
    if (message.clientReference) payload.tag = message.clientReference;
    if (message.callbackUrl) payload.applicationId = this.config.applicationId;
    const response = await this.transport.request({
      url: `https://${this.config.host || 'messaging.bandwidth.com'}/api/v2/users/${encodeURIComponent(this.config.userId)}/messages`,
      method: 'POST',
      auth: `${this.config.apiToken}:${this.config.apiSecret}`,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      timeoutMs: context.timeoutMs || message.timeoutMs,
      signal: context.signal || message.signal,
    });
    if (response.statusCode < 200 || response.statusCode >= 300) throw this.providerError(message, response, { providerCode: response.json?.code, message: response.json?.description || response.json?.message || `Bandwidth error (${response.statusCode}).` });
    return this.result(message, response, { providerMessageId: response.json?.id || response.headers.location?.split('/').pop() });
  }

  parseWebhook(payload = {}) {
    const value = Array.isArray(payload) ? payload[0] || {} : payload;
    const status = String(value.type || value.status || '').toLowerCase();
    return {
      eventId: value.id || `${value.message?.id || value.messageId || 'bandwidth'}:${status}`,
      providerMessageId: value.message?.id || value.messageId || null,
      status: status.includes('delivered') ? 'delivered' : status.includes('failed') || status.includes('rejected') ? 'failed' : status.includes('sent') ? 'sent' : 'unknown',
      errorCode: value.errorCode || null,
      raw: payload,
    };
  }
}

module.exports = { BandwidthProvider };

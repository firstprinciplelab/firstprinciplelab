"use strict";

const { BaseProvider } = require('./BaseProvider.cjs');

class TwilioProvider extends BaseProvider {
  static providerName = 'twilio';
  static capabilities = ['sms', 'mms', 'unicode', 'status-callback', 'client-reference'];

  constructor(config = {}, context = {}) {
    super(config, { ...context, name: 'twilio' });
    for (const key of ['accountSid', 'authToken', 'fromNumber']) if (!config[key]) throw new Error(`Twilio configuration requires ${key}.`);
  }

  async send(message, context = {}) {
    const params = new URLSearchParams();
    params.set('To', message.to);
    params.set('From', message.from || this.config.fromNumber);
    params.set('Body', message.text);
    for (const url of message.mediaUrls) params.append('MediaUrl', url);
    if (message.callbackUrl) params.set('StatusCallback', message.callbackUrl);
    const path = `/2010-04-01/Accounts/${encodeURIComponent(this.config.accountSid)}/Messages.json`;
    const response = await this.transport.request({
      url: `https://${this.config.host || 'api.twilio.com'}${path}`,
      method: 'POST',
      auth: `${this.config.accountSid}:${this.config.authToken}`,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
      timeoutMs: context.timeoutMs || message.timeoutMs,
      signal: context.signal || message.signal,
    });
    if (response.statusCode < 200 || response.statusCode >= 300) throw this.providerError(message, response, { providerCode: response.json?.code, message: response.json?.message || `Twilio error (${response.statusCode}).` });
    return this.result(message, response, { providerMessageId: response.json?.sid, status: response.json?.status || 'accepted' });
  }

  parseWebhook(payload = {}) {
    return {
      eventId: payload.EventSid || payload.MessageSid || `${payload.MessageSid || 'twilio'}:${payload.MessageStatus || payload.SmsStatus || 'unknown'}`,
      providerMessageId: payload.MessageSid || payload.SmsSid || null,
      status: normalizeStatus(payload.MessageStatus || payload.SmsStatus),
      errorCode: payload.ErrorCode || null,
      to: payload.To || null,
      from: payload.From || null,
      raw: payload,
    };
  }
}

function normalizeStatus(value) {
  const status = String(value || '').toLowerCase();
  if (['delivered', 'read'].includes(status)) return 'delivered';
  if (['failed', 'undelivered'].includes(status)) return 'failed';
  if (['sent', 'sending'].includes(status)) return 'sent';
  if (['queued', 'accepted', 'scheduled'].includes(status)) return 'queued';
  return status || 'unknown';
}

module.exports = { TwilioProvider };

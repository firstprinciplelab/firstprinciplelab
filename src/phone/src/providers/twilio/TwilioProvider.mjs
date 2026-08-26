'use strict';

import { createHmac, timingSafeEqual } from 'node:crypto';
import { BaseProvider } from '../BaseProvider.mjs';
import { ProviderError } from '../../errors/index.mjs';

function constantEqual(a, b) {
  const left = Buffer.from(String(a || '')); const right = Buffer.from(String(b || ''));
  return left.length === right.length && timingSafeEqual(left, right);
}

export class TwilioProvider extends BaseProvider {
  static providerName = 'twilio';
  static requiredConfig = ['accountSid', 'authToken', 'fromNumber'];
  static providerCapabilities = ['sms', 'mms', 'unicode', 'delivery-receipts', 'inbound', 'sender-id'];

  async send(message, context = {}) {
    const form = new URLSearchParams();
    form.set('To', Array.isArray(message.to) ? message.to[0] : message.to);
    form.set('From', message.from || this.config.fromNumber);
    form.set('Body', message.body);
    for (const url of message.mediaUrls || []) form.append('MediaUrl', url);
    if (message.callbackUrl || this.config.statusCallback) form.set('StatusCallback', message.callbackUrl || this.config.statusCallback);
    if (message.clientReference) form.set('ClientReference', message.clientReference);
    const response = await this.transport.request({
      provider: this.name, signal: context.signal, method: 'POST', protocol: 'https:',
      hostname: this.config.host || 'api.twilio.com',
      path: this.config.path || `/2010-04-01/Accounts/${encodeURIComponent(this.config.accountSid)}/Messages.json`,
      auth: `${this.config.accountSid}:${this.config.authToken}`,
      headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form.toString(), responseType: 'json',
    });
    this.ensureSuccess(response);
    const raw = response.body || {};
    return this.result(message, raw, { messageId: raw.sid, status: raw.status || 'accepted', providerRequestId: response.requestId });
  }

  async verifyWebhook(request = {}) {
    if (typeof this.config.verifyWebhook === 'function') return super.verifyWebhook(request);
    const signature = request.headers?.['x-twilio-signature'] || request.headers?.['X-Twilio-Signature'];
    if (!signature) return this.config.webhook?.verificationRequired !== true;
    const url = String(request.url || request.absoluteUrl || '');
    const params = request.body && typeof request.body === 'object' ? request.body : {};
    let payload = url;
    for (const key of Object.keys(params).sort()) payload += `${key}${params[key]}`;
    const expected = createHmac('sha1', this.config.authToken).update(payload).digest('base64');
    return constantEqual(signature, expected);
  }

  parseWebhook(request = {}) {
    const body = request.body || request;
    return { provider: this.name, providerMessageId: body.MessageSid || body.SmsSid, status: String(body.MessageStatus || body.SmsStatus || 'unknown').toLowerCase(), to: body.To, from: body.From, errorCode: body.ErrorCode || null, raw: body };
  }
}

export default TwilioProvider;

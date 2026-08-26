'use strict';

import { BaseProvider } from '../BaseProvider.mjs';
import { ProviderError } from '../../errors/index.mjs';

export class VonageProvider extends BaseProvider {
  static providerName = 'vonage';
  static aliases = ['nexmo'];
  static requiredConfig = ['apiKey', 'apiSecret', 'fromNumber'];
  static providerCapabilities = ['sms', 'unicode', 'delivery-receipts', 'inbound', 'sender-id'];

  async send(message, context = {}) {
    const form = new URLSearchParams({ api_key: this.config.apiKey, api_secret: this.config.apiSecret, to: Array.isArray(message.to) ? message.to[0] : message.to, from: message.from || this.config.fromNumber, text: message.body });
    if (message.encoding === 'ucs-2') form.set('type', 'unicode');
    if (message.callbackUrl || this.config.callbackUrl) form.set('callback', message.callbackUrl || this.config.callbackUrl);
    if (message.clientReference) form.set('client-ref', message.clientReference);
    const response = await this.transport.request({ provider: this.name, signal: context.signal, method: 'POST', protocol: 'https:', hostname: this.config.host || 'rest.nexmo.com', path: this.config.path || '/sms/json', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form.toString(), responseType: 'json' });
    this.ensureSuccess(response);
    const raw = response.body || {};
    const item = Array.isArray(raw.messages) ? raw.messages[0] : null;
    if (item && String(item.status) !== '0') throw new ProviderError(item['error-text'] || `Vonage rejected the message with status ${item.status}`, { provider: this.name, code: 'PHONE_PROVIDER_REJECTED', status: 422, retryable: false, details: { raw } });
    return this.result(message, raw, { messageId: item?.['message-id'], status: 'accepted', providerRequestId: response.requestId, cost: item?.['message-price'] });
  }
  parseWebhook(request = {}) { const body = request.body || request.query || request; return { provider: this.name, providerMessageId: body.messageId || body['message-id'] || body.message_id, status: String(body.status || 'unknown').toLowerCase(), to: body.to, from: body.msisdn || body.from, errorCode: body.errCode || null, raw: body }; }
}

export default VonageProvider;

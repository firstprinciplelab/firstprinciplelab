'use strict';

import { BaseProvider } from '../BaseProvider.mjs';

export class InfobipProvider extends BaseProvider {
  static providerName = 'infobip';
  static requiredConfig = ['apiKey', 'baseUrl', 'fromNumber'];
  static providerCapabilities = ['sms', 'unicode', 'delivery-receipts', 'inbound', 'sender-id'];

  async send(message, context = {}) {
    const base = String(this.config.baseUrl).replace(/^https?:\/\//i, '').replace(/\/$/, '');
    const payload = { messages: [{ from: message.from || this.config.fromNumber, destinations: [{ to: Array.isArray(message.to) ? message.to[0] : message.to }], text: message.body }] };
    if (message.callbackUrl || this.config.notifyUrl) payload.messages[0].notifyUrl = message.callbackUrl || this.config.notifyUrl;
    if (message.clientReference) payload.messages[0].callbackData = message.clientReference;
    const response = await this.transport.request({ provider: this.name, signal: context.signal, method: 'POST', protocol: 'https:', hostname: base, path: this.config.path || '/sms/2/text/advanced', headers: { 'content-type': 'application/json', authorization: `App ${this.config.apiKey}` }, body: JSON.stringify(payload), responseType: 'json' });
    this.ensureSuccess(response);
    const raw = response.body || {};
    const item = Array.isArray(raw.messages) ? raw.messages[0] : null;
    return this.result(message, raw, { messageId: item?.messageId, status: item?.status?.name || 'accepted', providerRequestId: response.requestId });
  }
  parseWebhook(request = {}) { const body = request.body || request; const item = Array.isArray(body.results) ? body.results[0] : body; return { provider: this.name, providerMessageId: item.messageId, status: String(item.status?.name || item.status || 'unknown').toLowerCase(), to: item.to, from: item.from, errorCode: item.error?.id || null, raw: body }; }
}

export default InfobipProvider;

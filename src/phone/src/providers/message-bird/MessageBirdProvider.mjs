'use strict';

import { BaseProvider } from '../BaseProvider.mjs';

export class MessageBirdProvider extends BaseProvider {
  static providerName = 'message-bird';
  static aliases = ['messagebird'];
  static requiredConfig = ['accessKey', 'fromNumber'];
  static providerCapabilities = ['sms', 'unicode', 'delivery-receipts', 'inbound', 'sender-id'];

  async send(message, context = {}) {
    const payload = { originator: message.from || this.config.fromNumber, recipients: Array.isArray(message.to) ? message.to : [message.to], body: message.body };
    if (message.callbackUrl || this.config.reportUrl) payload.reportUrl = message.callbackUrl || this.config.reportUrl;
    if (message.clientReference) payload.reference = message.clientReference;
    const response = await this.transport.request({ provider: this.name, signal: context.signal, method: 'POST', protocol: 'https:', hostname: this.config.host || 'rest.messagebird.com', path: this.config.path || '/messages', headers: { 'content-type': 'application/json', authorization: `AccessKey ${this.config.accessKey}` }, body: JSON.stringify(payload), responseType: 'json' });
    this.ensureSuccess(response);
    const raw = response.body || {};
    return this.result(message, raw, { messageId: raw.id, status: raw.status || 'accepted', providerRequestId: response.requestId });
  }
  parseWebhook(request = {}) { const body = request.body || request.query || request; return { provider: this.name, providerMessageId: body.id, status: String(body.status || 'unknown').toLowerCase(), to: body.recipient, from: body.originator, errorCode: body.statusErrorCode || null, raw: body }; }
}

export default MessageBirdProvider;

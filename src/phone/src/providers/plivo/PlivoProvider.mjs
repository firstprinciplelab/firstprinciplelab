'use strict';

import { BaseProvider } from '../BaseProvider.mjs';

export class PlivoProvider extends BaseProvider {
  static providerName = 'plivo';
  static requiredConfig = ['authId', 'authToken', 'fromNumber'];
  static providerCapabilities = ['sms', 'mms', 'unicode', 'delivery-receipts', 'inbound'];

  async send(message, context = {}) {
    const payload = { src: message.from || this.config.fromNumber, dst: Array.isArray(message.to) ? message.to.join('<') : message.to, text: message.body };
    if (message.mediaUrls?.length) payload.media_urls = message.mediaUrls;
    if (message.callbackUrl || this.config.url) payload.url = message.callbackUrl || this.config.url;
    const response = await this.transport.request({ provider: this.name, signal: context.signal, method: 'POST', protocol: 'https:', hostname: this.config.host || 'api.plivo.com', path: this.config.path || `/v1/Account/${encodeURIComponent(this.config.authId)}/Message/`, auth: `${this.config.authId}:${this.config.authToken}`, headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), responseType: 'json' });
    this.ensureSuccess(response);
    const raw = response.body || {};
    const id = Array.isArray(raw.message_uuid) ? raw.message_uuid[0] : raw.message_uuid || raw.messageUuid;
    return this.result(message, raw, { messageId: id, status: 'accepted', providerRequestId: response.requestId });
  }
  parseWebhook(request = {}) { const body = request.body || request; return { provider: this.name, providerMessageId: body.MessageUUID || body.message_uuid, status: String(body.Status || body.MessageStatus || 'unknown').toLowerCase(), to: body.To, from: body.From, errorCode: body.ErrorCode || null, raw: body }; }
}

export default PlivoProvider;

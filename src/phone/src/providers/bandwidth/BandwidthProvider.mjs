'use strict';

import { BaseProvider } from '../BaseProvider.mjs';

export class BandwidthProvider extends BaseProvider {
  static providerName = 'bandwidth';
  static aliases = ['bandwith'];
  static requiredConfig = ['apiToken', 'apiSecret', 'userId', 'fromNumber'];
  static providerCapabilities = ['sms', 'mms', 'unicode', 'delivery-receipts', 'inbound'];

  async send(message, context = {}) {
    const payload = { from: message.from || this.config.fromNumber, to: Array.isArray(message.to) ? message.to : [message.to], text: message.body };
    if (this.config.applicationId) payload.applicationId = this.config.applicationId;
    if (message.mediaUrls?.length) payload.media = message.mediaUrls;
    if (message.clientReference) payload.tag = message.clientReference;
    const response = await this.transport.request({ provider: this.name, signal: context.signal, method: 'POST', protocol: 'https:', hostname: this.config.host || 'messaging.bandwidth.com', path: this.config.path || `/api/v2/users/${encodeURIComponent(this.config.userId)}/messages`, auth: `${this.config.apiToken}:${this.config.apiSecret}`, headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), responseType: 'json' });
    this.ensureSuccess(response);
    const raw = response.body || {};
    return this.result(message, raw, { messageId: raw.id || raw.messageId, status: raw.state || 'accepted', providerRequestId: response.requestId });
  }
  parseWebhook(request = {}) { const body = request.body || request; const data = body.data || body; return { provider: this.name, providerMessageId: data.messageId || data.id, status: String(data.type || data.status || 'unknown').toLowerCase(), to: data.to, from: data.from, errorCode: data.errorCode || null, raw: body }; }
}

export default BandwidthProvider;

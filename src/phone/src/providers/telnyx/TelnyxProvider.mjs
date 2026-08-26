'use strict';

import { verify } from 'node:crypto';
import { BaseProvider } from '../BaseProvider.mjs';

export class TelnyxProvider extends BaseProvider {
  static providerName = 'telnyx';
  static requiredConfig = ['apiKey', 'fromNumber'];
  static providerCapabilities = ['sms', 'mms', 'unicode', 'delivery-receipts', 'inbound'];

  async send(message, context = {}) {
    const payload = { from: message.from || this.config.fromNumber, to: Array.isArray(message.to) ? message.to[0] : message.to, text: message.body };
    if (message.mediaUrls?.length) payload.media_urls = message.mediaUrls;
    if (this.config.messagingProfileId) payload.messaging_profile_id = this.config.messagingProfileId;
    if (message.callbackUrl || this.config.webhookUrl) payload.webhook_url = message.callbackUrl || this.config.webhookUrl;
    const response = await this.transport.request({ provider: this.name, signal: context.signal, method: 'POST', protocol: 'https:', hostname: this.config.host || 'api.telnyx.com', path: this.config.path || '/v2/messages', headers: { 'content-type': 'application/json', authorization: `Bearer ${this.config.apiKey}` }, body: JSON.stringify(payload), responseType: 'json' });
    this.ensureSuccess(response);
    const raw = response.body || {};
    const data = raw.data || raw;
    return this.result(message, raw, { messageId: data.id, status: data.to?.[0]?.status || 'accepted', providerRequestId: response.requestId });
  }
  async verifyWebhook(request = {}) {
    if (typeof this.config.verifyWebhook === 'function') return super.verifyWebhook(request);
    if (!this.config.publicKey) return this.config.webhook?.verificationRequired !== true;
    const signature = request.headers?.['telnyx-signature-ed25519'];
    const timestamp = request.headers?.['telnyx-timestamp'];
    if (!signature || !timestamp) return false;
    const body = Buffer.isBuffer(request.rawBody) ? request.rawBody : Buffer.from(typeof request.rawBody === 'string' ? request.rawBody : JSON.stringify(request.body || {}));
    return verify(null, Buffer.concat([Buffer.from(`${timestamp}|`), body]), this.config.publicKey, Buffer.from(signature, 'base64'));
  }
  parseWebhook(request = {}) { const body = request.body || request; const data = body.data?.payload || body.data || body; return { provider: this.name, providerMessageId: data.id || data.message_id, status: String(data.to?.[0]?.status || body.data?.event_type || data.status || 'unknown').toLowerCase(), to: data.to, from: data.from, errorCode: data.errors?.[0]?.code || null, raw: body }; }
}

export default TelnyxProvider;

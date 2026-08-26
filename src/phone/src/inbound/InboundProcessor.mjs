'use strict';

import { InboundMessage } from './InboundMessage.mjs';

export class InboundProcessor {
  constructor(options = {}) { this.providers = options.providers || new Map(); this.router = options.router || null; this.events = options.events || null; this.listeners = new Set(); }
  onMessage(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  async process(providerName, request) {
    const provider = this.providers.get(String(providerName).toLowerCase()); if (!provider) throw new Error(`Unknown phone provider: ${providerName}`);
    if (!await provider.verifyWebhook(request)) throw new Error('Inbound phone webhook verification failed');
    const parsed = provider.parseInbound ? await provider.parseInbound(request) : provider.parseWebhook(request);
    const message = parsed instanceof InboundMessage ? parsed : new InboundMessage({ provider: providerName, providerMessageId: parsed.providerMessageId, from: parsed.from, to: parsed.to, body: parsed.body || parsed.text || '', mediaUrls: parsed.mediaUrls || [], raw: parsed.raw || request.body || request });
    this.events?.emit('phone:inbound:received', message); for (const listener of this.listeners) await listener(message); if (this.router) await this.router.dispatch(message); return message;
  }
}
export default InboundProcessor;

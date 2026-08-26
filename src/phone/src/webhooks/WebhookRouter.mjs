'use strict';

export class WebhookRouter {
  constructor(options = {}) { this.receipts = options.receipts; this.inbound = options.inbound || null; this.replay = options.replay || null; }
  async handle(provider, request, options = {}) {
    const timestamp = request.headers?.['x-timestamp'] || request.headers?.['telnyx-timestamp'] || request.body?.timestamp;
    const signature = request.headers?.['x-signature'] || request.headers?.['x-twilio-signature'] || request.headers?.['telnyx-signature-ed25519'];
    if (this.replay && timestamp && signature) this.replay.check(`${provider}:${timestamp}:${signature}`, timestamp);
    if (options.type === 'inbound' && this.inbound) return this.inbound.process(provider, request);
    return this.receipts.process(provider, request, options);
  }
}
export default WebhookRouter;

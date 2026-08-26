'use strict';
import { HttpWebhookDefinition } from '#http/studio/index.js';
export default class StudioExampleWebhook extends HttpWebhookDefinition {
  static id = 'studio.webhooks.example';
  static name = 'webhooks.studio.example';
  static path = '/webhooks/studio/example';
  static request = Object.freeze({ contentTypes: Object.freeze(['application/json']), maxBytes: 256 * 1024, schema: null });
  static signature = Object.freeze({ required: true, header: 'x-rawnode-signature', timestampHeader: 'x-rawnode-timestamp', toleranceMs: 300_000, algorithm: 'sha256' });
  static idempotency = Object.freeze({ required: true, header: 'x-event-id', ttlMs: 7 * 86_400_000 });
}

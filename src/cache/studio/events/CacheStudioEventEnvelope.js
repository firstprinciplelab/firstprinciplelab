'use strict';
import { randomUUID } from 'node:crypto';
import { redact } from '../support/index.js';
export class CacheStudioEventEnvelope {
  constructor(type, payload = {}, options = {}) { this.id = options.id || randomUUID(); this.type = String(type); this.occurredAt = options.occurredAt || new Date().toISOString(); this.correlationId = options.correlationId || null; this.payload = Object.freeze(redact(payload)); Object.freeze(this); }
}
export default CacheStudioEventEnvelope;

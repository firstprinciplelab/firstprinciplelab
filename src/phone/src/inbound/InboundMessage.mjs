'use strict';
import { createId } from '../support/utilities.mjs';
export class InboundMessage { constructor(data = {}) { this.id = data.id || createId('inbound'); this.provider = data.provider || null; this.providerMessageId = data.providerMessageId || null; this.from = data.from || null; this.to = data.to || null; this.body = String(data.body || ''); this.mediaUrls = Object.freeze([...(data.mediaUrls || [])]); this.receivedAt = data.receivedAt || new Date(); this.raw = data.raw; Object.freeze(this); } }
export default InboundMessage;

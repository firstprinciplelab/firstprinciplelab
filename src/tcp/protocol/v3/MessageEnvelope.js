'use strict';
export class MessageEnvelope {
  constructor(options = {}) {
    this.id = options.id ?? options.messageId ?? 0;
    this.streamId = options.streamId ?? 0;
    this.type = options.type || options.event || null;
    this.payload = options.payload ?? options.data ?? null;
    this.deadline = options.deadline ?? null;
    this.trace = options.trace ?? null;
    this.tenant = options.tenant ?? null;
    this.meta = options.meta ?? null;
  }
  expired(now = Date.now()) { return Number.isFinite(this.deadline) && this.deadline <= now; }
  toJSON() { return { id: this.id, streamId: this.streamId, type: this.type, payload: this.payload, deadline: this.deadline, trace: this.trace, tenant: this.tenant, meta: this.meta }; }
}
export default MessageEnvelope;

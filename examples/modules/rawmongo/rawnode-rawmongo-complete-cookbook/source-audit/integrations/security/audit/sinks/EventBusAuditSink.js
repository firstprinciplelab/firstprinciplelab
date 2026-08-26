'use strict';

export class EventBusAuditSink {
  constructor(events, options = {}) { this.name = options.name || 'events'; this.events = events; this.eventName = options.eventName || 'security.audit.persisted'; }
  async write(entry) {
    if (typeof this.events?.dispatch === 'function') await this.events.dispatch(this.eventName, entry);
    else if (typeof this.events?.emit === 'function') this.events.emit(this.eventName, entry);
    return true;
  }
  async writeBatch(entries) { for (const entry of entries) await this.write(entry); return entries.length; }
  health() { return { ok: !!this.events, ready: !!this.events, live: true, name: this.name }; }
  async close() {}
}
export default EventBusAuditSink;

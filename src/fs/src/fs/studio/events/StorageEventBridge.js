'use strict';

import { randomId, redact, safeError } from '../support/index.js';

const SAFE_EVENTS = new Set([
  'storage:upload:created', 'storage:upload:progress', 'storage:upload:completed', 'storage:upload:failed',
  'storage:asset:admitted', 'storage:asset:classified', 'storage:asset:quarantined', 'storage:asset:published',
  'storage:variant:requested', 'storage:variant:completed', 'storage:variant:failed',
  'storage:download:started', 'storage:download:completed', 'storage:integrity:failed',
  'storage:retention:due', 'storage:reconciliation:resolved',
]);

export class StorageEventBridge {
  constructor(options = {}) { this.eventsResolver = options.eventsResolver || (() => options.events || null); this.historyLimit = Math.max(0, Number(options.historyLimit) || 100); this.history = []; }
  async dispatch(name, payload = {}, options = {}) {
    const event = String(name || '');
    if (!event.startsWith('storage:')) throw new TypeError('Storage event names must begin with storage:.');
    const envelope = Object.freeze({ schemaVersion: 1, eventId: randomId('storage-event'), event, timestamp: new Date().toISOString(), correlationId: options.correlationId || payload.correlationId || null, tenantId: options.tenantId || payload.tenantId || null, assetId: payload.assetId || null, uploadSessionId: payload.sessionId || payload.uploadSessionId || null, payload: redact(payload) });
    if (this.historyLimit) { this.history.push(envelope); if (this.history.length > this.historyLimit) this.history.splice(0, this.history.length - this.historyLimit); }
    const events = this.eventsResolver();
    try {
      if (events?.dispatch) await events.dispatch(event, envelope);
      else if (events?.emit) events.emit(event, envelope);
    } catch (error) {
      if (options.failFast) throw error;
      return { ok: false, envelope, error: safeError(error) };
    }
    return { ok: true, envelope, known: SAFE_EVENTS.has(event) };
  }
  snapshot() { return { history: [...this.history], count: this.history.length }; }
}

export default StorageEventBridge;

'use strict';

import { redact, safeError } from '../support/index.js';

export class EditorStudioEventBridge {
  constructor(options = {}) { this.eventsResolver = options.eventsResolver || (() => null); this.logger = options.logger || console; this.historyLimit = Number(options.historyLimit) || 100; this.history = []; }
  events() { return this.eventsResolver?.() || null; }
  async emit(name, payload = {}, options = {}) {
    const envelope = Object.freeze({ event: String(name), eventId: options.eventId || null, documentId: payload.documentId || null, definitionId: payload.definitionId || null, publicationId: payload.publicationId || null, actorId: payload.actorId || null, tenantId: payload.tenantId || null, workspaceId: payload.workspaceId || null, correlationId: payload.correlationId || null, timestamp: new Date().toISOString(), payload: redact(payload) });
    this.history.push(envelope); if (this.history.length > this.historyLimit) this.history.splice(0, this.history.length - this.historyLimit);
    const events = this.events();
    try { if (events?.dispatchDeferred) events.dispatchDeferred(name, envelope); else if (events?.dispatch) await events.dispatch(name, envelope); else events?.emit?.(name, envelope); }
    catch (error) { this.logger?.warn?.('[EditorStudio] event dispatch failed', { event: name, error: safeError(error) }); }
    return envelope;
  }
  snapshot() { return { history: [...this.history], count: this.history.length }; }
}
export default EditorStudioEventBridge;

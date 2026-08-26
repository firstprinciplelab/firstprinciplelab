'use strict';
export default class GeneratePublishedSnapshot {
  static event = 'editor:workflow:transitioned';
  constructor(app) { this.app = app; }
  async handle(payload = {}) {
    const events = this.app.resolve?.('events');
    events?.dispatchDeferred?.('editor:workflow:transitioned:handled', { documentId: payload.documentId || null, publicationId: payload.publicationId || null });
    return { ok: true };
  }
}

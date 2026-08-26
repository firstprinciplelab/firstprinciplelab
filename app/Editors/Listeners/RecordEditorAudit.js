'use strict';
export default class RecordEditorAudit {
  static event = 'editor:document:updated';
  constructor(app) { this.app = app; }
  async handle(payload = {}) {
    const events = this.app.resolve?.('events');
    events?.dispatchDeferred?.('editor:document:updated:handled', { documentId: payload.documentId || null, publicationId: payload.publicationId || null });
    return { ok: true };
  }
}

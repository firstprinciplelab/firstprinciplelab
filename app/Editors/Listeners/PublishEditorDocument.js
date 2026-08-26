'use strict';
export default class PublishEditorDocument {
  static event = 'editor:publication:requested';
  constructor(app) { this.app = app; }
  async handle(payload = {}) {
    const events = this.app.resolve?.('events');
    events?.dispatchDeferred?.('editor:publication:requested:handled', { documentId: payload.documentId || null, publicationId: payload.publicationId || null });
    return { ok: true };
  }
}

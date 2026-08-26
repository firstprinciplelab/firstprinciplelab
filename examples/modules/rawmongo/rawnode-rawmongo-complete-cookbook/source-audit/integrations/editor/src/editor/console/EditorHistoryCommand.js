'use strict';

export class EditorHistoryCommand {
  constructor(app) {
    this.app = app;
    this.name = 'editor:history';
    this.signature = 'editor:history {id} {--tenant=} {--limit=50}';
    this.description = 'List editor operations and revisions for a document.';
  }

  async handle(args = {}) {
    const id = args.id || args._?.[0];
    const context = { tenantId: args.tenant || args.tenantId };
    const limit = Number(args.limit || 50);
    const engine = this.app.resolve('editor');
    const [operations, revisions] = await Promise.all([
      engine.history(id, { ...context, limit }),
      engine.revisions(id, { ...context, limit }),
    ]);
    return { ok: true, documentId: id, operations, revisions };
  }
}

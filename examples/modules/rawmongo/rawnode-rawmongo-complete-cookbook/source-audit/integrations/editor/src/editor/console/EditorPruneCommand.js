'use strict';

export class EditorPruneCommand {
  constructor(app) {
    this.app = app;
    this.name = 'editor:prune';
    this.signature = 'editor:prune {id} {--days=365} {--tenant=} {--workspace=} {--operations} {--revisions} {--dry-run}';
    this.description = 'Apply editor operation and revision retention policy.';
  }

  async handle(args = {}) {
    const id = args.id || args._?.[0];
    const days = Math.max(1, Number(args.days) || 365);
    const before = new Date(Date.now() - days * 24 * 60 * 60 * 1_000).toISOString();
    const context = {
      tenantId: args.tenant || args.tenantId,
      workspaceId: args.workspace || args.workspaceId,
    };
    if (args.dryRun === true || args['dry-run'] === true) return { ok: true, documentId: id, before, dryRun: true };
    const history = this.app.resolve('editor.history');
    const explicit = args.operations === true || args.revisions === true;
    const result = await history.prune?.(id, {
      ...context,
      context,
      before,
      operations: explicit ? args.operations === true : true,
      revisions: explicit ? args.revisions === true : true,
    });
    return { ok: true, documentId: id, before, ...(result || { operations: 0, revisions: 0 }) };
  }
}

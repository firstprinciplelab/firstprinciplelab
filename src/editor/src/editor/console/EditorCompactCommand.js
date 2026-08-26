'use strict';

import { createEditorId } from '../core/uid.js';

export class EditorCompactCommand {
  constructor(app) {
    this.app = app;
    this.name = 'editor:compact';
    this.signature = 'editor:compact {id} {--keep=250} {--tenant=} {--workspace=} {--dry-run}';
    this.description = 'Create a safety revision and compact old operation history.';
  }

  async handle(args = {}) {
    const id = args.id || args._?.[0];
    const keep = Math.max(1, Number(args.keep) || 250);
    const context = {
      actorId: args.actor || 'console',
      tenantId: args.tenant || args.tenantId,
      workspaceId: args.workspace || args.workspaceId,
      transport: 'console',
    };
    const engine = this.app.resolve('editor');
    const operations = await engine.historyRepository.listOperations(id, {
      ...context,
      context,
      limit: Math.min(10_000, keep + 10_000),
    });
    if (operations.length <= keep) return { ok: true, documentId: id, compacted: 0, retained: operations.length };
    const sorted = operations.slice().sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
    const cutoff = sorted[sorted.length - keep]?.createdAt;
    if (args.dryRun === true || args['dry-run'] === true) {
      return { ok: true, documentId: id, compacted: sorted.length - keep, retained: keep, cutoff, dryRun: true };
    }

    const document = await engine.get(id, { ...context, create: false, bypassCache: true });
    await engine.historyRepository?.saveRevision?.(document, {
      id: createEditorId('rev'),
      reason: 'compaction',
      actorId: context.actorId,
    }, { ...context, context });
    const result = await engine.historyRepository?.prune?.(id, {
      ...context,
      context,
      before: cutoff,
      operations: true,
      revisions: false,
    });
    return { ok: true, documentId: id, compacted: Number(result?.operations || 0), retained: keep, cutoff };
  }
}

'use strict';

export class EditorRestoreCommand {
  constructor(app) {
    this.app = app;
    this.name = 'editor:restore';
    this.signature = 'editor:restore {id} {version} {--tenant=} {--actor=}';
    this.description = 'Restore an editor document to a stored revision using a versioned operation.';
  }

  async handle(args = {}) {
    const id = args.id || args._?.[0];
    const version = Number(args.version || args._?.[1]);
    const result = await this.app.resolve('editor').restore(id, version, {
      tenantId: args.tenant || args.tenantId,
      actorId: args.actor || 'console',
      transport: 'console',
    });
    return { ok: true, documentId: id, restoredFrom: version, version: result.document.version, operationId: result.operation.id };
  }
}

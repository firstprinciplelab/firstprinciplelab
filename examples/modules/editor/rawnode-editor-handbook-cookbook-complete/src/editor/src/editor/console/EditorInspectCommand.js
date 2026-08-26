'use strict';

export class EditorInspectCommand {
  constructor(app) {
    this.app = app;
    this.name = 'editor:inspect';
    this.signature = 'editor:inspect {id} {--tenant=} {--full}';
    this.description = 'Inspect a redacted editor document summary.';
  }

  async handle(args = {}) {
    const id = args.id || args._?.[0];
    const tenantId = args.tenant || args.tenantId;
    const document = await this.app.resolve('editor').get(id, { tenantId, create: false });
    if (!document) return { ok: false, found: false, id };
    if (args.full === true) return { ok: true, found: true, document };
    return {
      ok: true,
      found: true,
      document: {
        id: document.id,
        version: document.version,
        schemaVersion: document.schemaVersion,
        status: document.status,
        title: document.title,
        tenantId: document.tenantId,
        workspaceId: document.workspaceId,
        blocks: document.blocks.length,
        blockTypes: Object.fromEntries(Array.from(document.blocks.reduce((map, block) => map.set(block.type, (map.get(block.type) || 0) + 1), new Map()))),
        createdAt: document.createdAt,
        updatedAt: document.updatedAt,
      },
    };
  }
}

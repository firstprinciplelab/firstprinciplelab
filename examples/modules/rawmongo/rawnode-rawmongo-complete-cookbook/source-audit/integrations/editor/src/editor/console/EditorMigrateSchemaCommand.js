'use strict';

export class EditorMigrateSchemaCommand {
  constructor(app) {
    this.app = app;
    this.name = 'editor:migrate-schema';
    this.signature = 'editor:migrate-schema {--tenant=} {--workspace=} {--limit=1000} {--dry-run}';
    this.description = 'Upgrade persisted editor documents to the currently compiled schema version.';
  }

  async handle(args = {}) {
    const engine = this.app.resolve('editor');
    const repository = engine.repository;
    const context = {
      actorId: args.actor || 'console',
      tenantId: args.tenant || args.tenantId,
      workspaceId: args.workspace || args.workspaceId,
      transport: 'console',
    };
    const limit = Math.max(1, Math.min(10_000, Number(args.limit) || 1_000));
    const rows = await repository.list({ ...context, context, limit });
    const target = engine.schema.version;
    const migrated = [];
    const current = [];
    const failed = [];

    for (const row of rows) {
      const sourceVersion = Number(row.schemaVersion || 1);
      if (sourceVersion >= target) { current.push(row.id); continue; }
      if (args.dryRun === true || args['dry-run'] === true) {
        migrated.push({ id: row.id, from: sourceVersion, to: target, dryRun: true });
        continue;
      }
      try {
        const normalized = engine.schema.migrateDocument(row, target, context).document;
        const result = await engine.apply(row.id, {
          type: 'replace_document',
          baseVersion: row.version,
          document: normalized,
        }, context);
        migrated.push({ id: row.id, from: sourceVersion, to: target, version: result.document.version });
      } catch (error) {
        failed.push({ id: row.id, code: error.code || 'EDITOR_SCHEMA_MIGRATION_FAILED', message: error.message });
      }
    }

    return { ok: failed.length === 0, targetSchemaVersion: target, scanned: rows.length, migrated, current: current.length, failed };
  }
}

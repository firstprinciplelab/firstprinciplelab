'use strict';

import { randomUUID } from 'node:crypto';
import { Mongo } from '#rawmongo';

export default class RawMongoWorkflowAuditRepository {
  constructor(options = {}) {
    this.collectionName = options.collection || 'editor_workflow_audit';
    this.database = options.database || process.env.MONGO_DB || undefined;
  }

  collection() {
    return Mongo.collection(this.collectionName, { database: this.database });
  }

  async record({ document, entry, scope }) {
    const row = {
      id: randomUUID(),
      tenant_id: scope.tenantId,
      workspace_id: scope.workspaceId,
      document_id: String(document.id),
      actor_id: entry.actorId || scope.actorId || null,
      from: entry.from,
      to: entry.to,
      reason: entry.reason || null,
      document_version: Number(document.version || 0),
      created_at: entry.timestamp || new Date().toISOString(),
    };
    await this.collection().insertOne(row);
    return row;
  }

  async list({ tenantId, workspaceId, documentId, limit = 100 }) {
    return this.collection()
      .find({ tenant_id: tenantId, workspace_id: workspaceId, document_id: String(documentId) })
      .sort({ created_at: -1 })
      .limit(Math.max(1, Math.min(500, Number(limit) || 100)))
      .toArray();
  }

  async close() {}
}

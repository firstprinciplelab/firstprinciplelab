'use strict';

import { Mongo } from '#rawmongo';
import { currentEditorScope } from '../Services/EditorScope.js';

function clone(value) {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function toStorage(thread, scope) {
  return {
    ...clone(thread),
    tenantId: scope.tenantId,
    workspaceId: scope.workspaceId,
    documentId: String(thread.documentId),
    tenant_id: scope.tenantId,
    workspace_id: scope.workspaceId,
    document_id: String(thread.documentId),
    created_at: thread.createdAt,
    updated_at: thread.updatedAt,
  };
}

function fromStorage(value) {
  if (!value) return null;
  return {
    ...clone(value),
    tenantId: value.tenantId || value.tenant_id,
    workspaceId: value.workspaceId || value.workspace_id,
    documentId: value.documentId || value.document_id,
    createdAt: value.createdAt || value.created_at,
    updatedAt: value.updatedAt || value.updated_at,
  };
}

export default class RawMongoCommentRepository {
  constructor(options = {}) {
    this.collectionName = options.collection || 'editor_comments';
    this.database = options.database || process.env.MONGO_DB || undefined;
  }

  collection() {
    return Mongo.collection(this.collectionName, { database: this.database });
  }

  filter(extra = {}) {
    const scope = currentEditorScope();
    return {
      tenant_id: scope.tenantId,
      workspace_id: scope.workspaceId,
      ...extra,
    };
  }

  async get(id) {
    return fromStorage(await this.collection().findOne(this.filter({ id: String(id) })));
  }

  async list(documentId) {
    const rows = await this.collection()
      .find(this.filter({ document_id: String(documentId) }))
      .sort({ updated_at: -1 })
      .toArray();
    return rows.map(fromStorage);
  }

  async put(thread) {
    const scope = currentEditorScope();
    if (thread.tenantId && String(thread.tenantId) !== scope.tenantId) {
      throw Object.assign(new Error('Cross-tenant comment write denied.'), { code: 'EDITOR_TENANT_MISMATCH' });
    }
    if (thread.workspaceId && String(thread.workspaceId) !== scope.workspaceId) {
      throw Object.assign(new Error('Cross-workspace comment write denied.'), { code: 'EDITOR_WORKSPACE_MISMATCH' });
    }
    const storage = toStorage(thread, scope);
    await this.collection().replaceOne(
      this.filter({ id: String(thread.id) }),
      storage,
      { upsert: true },
    );
    return fromStorage(await this.collection().findOne(this.filter({ id: String(thread.id) })));
  }

  async delete(id) {
    const result = await this.collection().deleteOne(this.filter({ id: String(id) }));
    return Number(result?.deletedCount || 0) > 0;
  }

  async close() {}
}

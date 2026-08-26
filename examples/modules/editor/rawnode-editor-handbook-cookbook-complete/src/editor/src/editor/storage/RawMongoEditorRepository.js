'use strict';

import { requireRawMongo } from './RawMongoRuntime.js';
import { EditorRepository } from './EditorRepository.js';
import { contextScope, iso, isDuplicateKeyError } from './utils.js';

function date(value, fallback = new Date()) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  const parsed = new Date(value || fallback);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

function storageFields(document, options = {}) {
  const scope = contextScope(options);
  const tenantId = document.tenantId ?? scope.tenant_id ?? null;
  const workspaceId = document.workspaceId ?? scope.workspace_id ?? null;
  return {
    id: String(document.id),
    type: 'document',
    schema_version: Number(document.schemaVersion || 1),
    version: Number(document.version || 0),
    title: String(document.title || 'Untitled'),
    status: String(document.status || 'draft'),
    tenant_id: tenantId == null ? null : String(tenantId),
    workspace_id: workspaceId == null ? null : String(workspaceId),
    meta: document.meta || {},
    blocks: Array.isArray(document.blocks) ? document.blocks : [],
    created_at: date(document.createdAt),
    updated_at: date(document.updatedAt),
  };
}

function fromStorage(value, options = {}) {
  if (!value) return null;
  const document = {
    id: String(value.id || value._id),
    type: 'document',
    schemaVersion: Number(value.schemaVersion ?? value.schema_version ?? 1),
    version: Number(value.version || 0),
    title: String(value.title || 'Untitled'),
    status: String(value.status || 'draft'),
    tenantId: value.tenantId ?? value.tenant_id ?? null,
    workspaceId: value.workspaceId ?? value.workspace_id ?? null,
    meta: value.meta || {},
    blocks: Array.isArray(value.blocks) ? value.blocks : [],
    createdAt: iso(value.createdAt || value.created_at),
    updatedAt: iso(value.updatedAt || value.updated_at),
  };
  if (options.includeInternal) {
    Object.defineProperty(document, '__editorInternal', {
      enumerable: false,
      configurable: false,
      value: {
        recentOperationIds: Array.isArray(value.editor_recent_operation_ids)
          ? value.editor_recent_operation_ids.map(String)
          : [],
        storageId: value._id,
      },
    });
  }
  return document;
}

export class RawMongoEditorRepository extends EditorRepository {
  constructor(options = {}) {
    super();
    this.collectionName = options.collection || 'editor_documents';
    this.database = options.database;
    this.recentOperationIds = Math.max(8, Number(options.recentOperationIds) || 128);
    this.supportsTransactions = options.supportsTransactions !== false;
  }

  collection(options = {}) {
    return requireRawMongo().collection(this.collectionName, {
      database: options.database || this.database,
      session: options.session,
    });
  }

  _scope(id, options = {}) {
    return {
      ...contextScope(options),
      $or: [{ _id: String(id) }, { id: String(id) }],
    };
  }

  async findRaw(id, options = {}) {
    return this.collection(options).findOne(this._scope(id, options), { session: options.session });
  }

  async find(id, options = {}) {
    return fromStorage(await this.findRaw(id, options), options);
  }

  async create(document, options = {}) {
    const storage = { _id: String(document.id), ...storageFields(document, options), editor_recent_operation_ids: [] };
    try {
      await this.collection(options).insertOne(storage, { session: options.session });
      return fromStorage(storage, options);
    } catch (error) {
      if (isDuplicateKeyError(error) && options.returnExisting !== false) return this.find(document.id, options);
      throw error;
    }
  }

  async save(document, options = {}) {
    const existing = await this.findRaw(document.id, options);
    const filter = existing
      ? { _id: existing._id, ...contextScope(options) }
      : { _id: String(document.id), ...contextScope(options) };
    const fields = storageFields(document, options);
    const result = await this.collection(options).findOneAndUpdate(
      filter,
      {
        $set: fields,
        $setOnInsert: { _id: String(document.id), editor_recent_operation_ids: [] },
      },
      { upsert: true, returnDocument: 'after', session: options.session },
    );
    return fromStorage(result || { _id: String(document.id), ...fields }, options);
  }

  async compareAndSwap(document, expectedVersion, options = {}) {
    const fields = storageFields(document, options);
    const update = { $set: fields };
    if (options.operationId) {
      update.$push = {
        editor_recent_operation_ids: {
          $each: [String(options.operationId)],
          $slice: -Math.max(8, Number(options.recentOperationIds) || this.recentOperationIds),
        },
      };
    }

    const result = await this.collection(options).findOneAndUpdate(
      { ...this._scope(document.id, options), version: Number(expectedVersion) },
      update,
      { returnDocument: 'after', session: options.session },
    );
    return fromStorage(result, { ...options, includeInternal: true });
  }

  async delete(id, options = {}) {
    const result = await this.collection(options).deleteOne(this._scope(id, options), { session: options.session });
    return Number(result?.deletedCount || 0) > 0;
  }

  async list(options = {}) {
    const filter = { ...contextScope(options) };
    if (options.status) filter.status = String(options.status);
    const limit = Math.max(1, Math.min(10_000, Number(options.limit) || 100));
    const cursor = this.collection(options).find(filter, { session: options.session })
      .sort(options.sort || { updated_at: -1 })
      .limit(limit);
    const rows = await cursor.toArray();
    return rows.map((row) => fromStorage(row, options));
  }

  async withTransaction(callback, options = {}) {
    return requireRawMongo().transaction(
      async (session) => callback({ session, atomic: true }),
      {
        database: options.database || this.database,
        transactionOptions: {
          retries: Math.max(0, Number(options.retries) || 0),
          commitRetries: Math.max(0, Number(options.commitRetries) || 0),
        },
      },
    );
  }

  async health() {
    await requireRawMongo().ping({ database: this.database });
    return { ok: true, driver: 'rawmongo', collection: this.collectionName, database: this.database || null };
  }
}

'use strict';

import { requireRawMongo } from './RawMongoRuntime.js';
import { createEditorId } from '../core/uid.js';
import { EditorOutboxRepository } from './EditorOutboxRepository.js';
import { contextScope, iso, isDuplicateKeyError } from './utils.js';

function fromStorage(value) {
  if (!value) return null;
  return {
    id: String(value.id || value._id),
    event: value.event,
    payload: value.payload || {},
    tenantId: value.tenant_id ?? null,
    workspaceId: value.workspace_id ?? null,
    documentId: value.document_id ?? null,
    operationId: value.operation_id ?? null,
    status: value.status || 'pending',
    attempts: Number(value.attempts || 0),
    lastError: value.last_error || null,
    createdAt: iso(value.created_at),
    nextAttemptAt: value.next_attempt_at ? iso(value.next_attempt_at) : null,
    publishedAt: value.published_at ? iso(value.published_at) : null,
  };
}

export class RawMongoEditorOutboxRepository extends EditorOutboxRepository {
  constructor(options = {}) {
    super();
    this.collectionName = options.collection || 'editor_outbox';
    this.database = options.database;
  }

  collection(options = {}) {
    return requireRawMongo().collection(this.collectionName, { database: options.database || this.database, session: options.session });
  }

  async enqueue(event, options = {}) {
    const scope = contextScope({ ...options, tenantId: event.tenantId ?? options.tenantId, workspaceId: event.workspaceId ?? options.workspaceId });
    const value = {
      _id: event.id || createEditorId('outbox'),
      id: event.id || undefined,
      event: String(event.event || event.type || 'editor:event'),
      payload: event.payload || {},
      tenant_id: scope.tenant_id ?? null,
      workspace_id: scope.workspace_id ?? null,
      document_id: event.documentId == null ? null : String(event.documentId),
      operation_id: event.operationId == null ? null : String(event.operationId),
      status: 'pending',
      attempts: 0,
      last_error: null,
      created_at: new Date(event.createdAt || Date.now()),
      next_attempt_at: new Date(event.nextAttemptAt || Date.now()),
      published_at: null,
    };
    try {
      await this.collection(options).insertOne(value, { session: options.session });
      return fromStorage(value);
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const existing = await this.collection(options).findOne({
        tenant_id: value.tenant_id,
        workspace_id: value.workspace_id,
        document_id: value.document_id,
        operation_id: value.operation_id,
        event: value.event,
      }, { session: options.session });
      if (existing) return fromStorage(existing);
      throw error;
    }
  }

  async pending(options = {}) {
    const limit = Math.max(1, Math.min(1_000, Number(options.limit) || 100));
    const filter = {
      ...contextScope(options),
      status: 'pending',
      next_attempt_at: { $lte: new Date() },
    };
    const rows = await this.collection(options).find(filter, { session: options.session })
      .sort({ created_at: 1 })
      .limit(limit)
      .toArray();
    return rows.map(fromStorage);
  }

  async markPublished(id, options = {}) {
    const value = await this.collection(options).findOneAndUpdate(
      { _id: String(id), ...contextScope(options) },
      { $set: { status: 'published', published_at: new Date(), last_error: null } },
      { returnDocument: 'after', session: options.session },
    );
    return fromStorage(value);
  }

  async markFailed(id, error, options = {}) {
    const attempts = Math.max(1, Number(options.attempts) || 1);
    const delayMs = Math.min(60 * 60 * 1000, 1_000 * (2 ** Math.min(attempts, 10)));
    const value = await this.collection(options).findOneAndUpdate(
      { _id: String(id), ...contextScope(options) },
      {
        $inc: { attempts: 1 },
        $set: {
          status: attempts >= Number(options.maxAttempts || 10) ? 'dead' : 'pending',
          last_error: String(error?.message || error || 'unknown').slice(0, 8_192),
          next_attempt_at: new Date(Date.now() + delayMs),
        },
      },
      { returnDocument: 'after', session: options.session },
    );
    return fromStorage(value);
  }

  async health() {
    await requireRawMongo().ping({ database: this.database });
    return { ok: true, driver: 'rawmongo', collection: this.collectionName };
  }
}

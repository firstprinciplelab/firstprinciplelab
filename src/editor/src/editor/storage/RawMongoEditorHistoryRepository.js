'use strict';

import { requireRawMongo } from './RawMongoRuntime.js';
import { createEditorId } from '../core/uid.js';
import { EditorHistoryRepository } from './EditorHistoryRepository.js';
import { contextScope, iso, isDuplicateKeyError } from './utils.js';

function operationFromStorage(value) {
  if (!value) return null;
  return {
    id: String(value.operation_id || value.id || value._id),
    operationId: String(value.operation_id || value.id || value._id),
    documentId: String(value.document_id),
    tenantId: value.tenant_id ?? null,
    workspaceId: value.workspace_id ?? null,
    type: value.type,
    actorId: value.actor_id ?? null,
    clientId: value.client_id ?? null,
    clientSequence: value.client_sequence ?? null,
    baseVersion: value.base_version ?? null,
    version: value.version ?? null,
    status: value.status || 'committed',
    operation: value.operation || null,
    inverse: value.inverse || null,
    touchedBlockIds: value.touched_block_ids || [],
    result: value.result || null,
    error: value.error || null,
    createdAt: iso(value.created_at),
    committedAt: value.committed_at ? iso(value.committed_at) : null,
    leaseId: value.lease_id ?? null,
    leaseExpiresAt: value.lease_expires_at ? iso(value.lease_expires_at) : null,
    claimedAt: value.claimed_at ? iso(value.claimed_at) : null,
  };
}

function revisionFromStorage(value) {
  if (!value) return null;
  return {
    id: String(value.id || value._id),
    documentId: String(value.document_id),
    tenantId: value.tenant_id ?? null,
    workspaceId: value.workspace_id ?? null,
    version: Number(value.version || 0),
    operationId: value.operation_id ?? null,
    actorId: value.actor_id ?? null,
    reason: value.reason || 'snapshot',
    document: value.document || null,
    previousHash: value.previous_hash ?? null,
    integrityHash: value.integrity_hash ?? null,
    createdAt: iso(value.created_at),
  };
}

export class RawMongoEditorHistoryRepository extends EditorHistoryRepository {
  constructor(options = {}) {
    super();
    this.operationsCollection = options.operationsCollection || 'editor_operations';
    this.revisionsCollection = options.revisionsCollection || 'editor_revisions';
    this.database = options.database;
  }

  operations(options = {}) {
    return requireRawMongo().collection(this.operationsCollection, { database: options.database || this.database, session: options.session });
  }

  revisions(options = {}) {
    return requireRawMongo().collection(this.revisionsCollection, { database: options.database || this.database, session: options.session });
  }

  _operationScope(operationId, options = {}) {
    const filter = { ...contextScope(options), operation_id: String(operationId) };
    if (options.documentId) filter.document_id = String(options.documentId);
    return filter;
  }

  async findOperation(operationId, options = {}) {
    const value = await this.operations(options).findOne(this._operationScope(operationId, options), { session: options.session });
    return operationFromStorage(value);
  }

  async reserveOperation(record, options = {}) {
    const scope = contextScope({ ...options, tenantId: record.tenantId ?? options.tenantId, workspaceId: record.workspaceId ?? options.workspaceId });
    const value = {
      _id: createEditorId('oplog'),
      operation_id: String(record.operationId || record.id),
      document_id: String(record.documentId),
      tenant_id: scope.tenant_id ?? null,
      workspace_id: scope.workspace_id ?? null,
      type: String(record.type || record.operation?.type || ''),
      actor_id: record.actorId == null ? null : String(record.actorId),
      client_id: record.clientId == null ? null : String(record.clientId),
      client_sequence: record.clientSequence ?? null,
      base_version: record.baseVersion ?? null,
      version: record.version ?? null,
      status: record.status || 'reserved',
      operation: record.operation || null,
      inverse: record.inverse || null,
      touched_block_ids: record.touchedBlockIds || [],
      result: record.result || null,
      error: record.error || null,
      created_at: new Date(record.createdAt || Date.now()),
      committed_at: record.committedAt ? new Date(record.committedAt) : null,
      lease_id: record.leaseId ?? null,
      lease_expires_at: record.leaseExpiresAt ? new Date(record.leaseExpiresAt) : null,
      claimed_at: record.claimedAt ? new Date(record.claimedAt) : null,
    };
    await this.operations(options).insertOne(value, { session: options.session });
    return operationFromStorage(value);
  }

  async claimOperation(operationId, claim = {}, options = {}) {
    const now = new Date(claim.now || Date.now());
    const leaseExpiresAt = new Date(claim.leaseExpiresAt || (now.getTime() + 30_000));
    const claimedAt = new Date(claim.claimedAt || now);
    const value = await this.operations(options).findOneAndUpdate(
      {
        ...this._operationScope(operationId, options),
        status: 'reserved',
        $or: [
          { lease_expires_at: { $lte: now } },
          { lease_expires_at: null },
          { lease_expires_at: { $exists: false } },
        ],
      },
      {
        $set: {
          lease_id: claim.leaseId == null ? null : String(claim.leaseId),
          lease_expires_at: leaseExpiresAt,
          claimed_at: claimedAt,
        },
      },
      { returnDocument: 'after', session: options.session },
    );
    return operationFromStorage(value);
  }

  async completeOperation(operationId, patch = {}, options = {}) {
    const set = {
      status: patch.status || 'committed',
      version: patch.version ?? patch.resultVersion ?? null,
      inverse: patch.inverse ?? null,
      touched_block_ids: patch.touchedBlockIds || [],
      result: patch.result || null,
      error: patch.error || null,
      committed_at: new Date(patch.committedAt || Date.now()),
      lease_id: null,
      lease_expires_at: null,
    };
    const value = await this.operations(options).findOneAndUpdate(
      this._operationScope(operationId, options),
      { $set: set },
      { returnDocument: 'after', session: options.session },
    );
    return operationFromStorage(value);
  }

  async markOperationFailed(operationId, patch = {}, options = {}) {
    return this.completeOperation(operationId, { ...patch, status: patch.status || 'failed' }, options);
  }

  async saveOperation(record, options = {}) {
    return this.reserveOperation({ ...record, status: record.status || 'committed' }, options);
  }

  async saveRevision(document, metadata = {}, options = {}) {
    const scope = contextScope({ ...options, tenantId: document.tenantId ?? options.tenantId, workspaceId: document.workspaceId ?? options.workspaceId });
    const value = {
      _id: metadata.id || createEditorId('rev'),
      id: metadata.id || undefined,
      document_id: String(document.id),
      tenant_id: scope.tenant_id ?? null,
      workspace_id: scope.workspace_id ?? null,
      version: Number(document.version || 0),
      operation_id: metadata.operationId == null ? null : String(metadata.operationId),
      actor_id: metadata.actorId == null ? null : String(metadata.actorId),
      reason: metadata.reason || 'snapshot',
      document,
      previous_hash: metadata.previousHash ?? null,
      integrity_hash: metadata.integrityHash ?? null,
      created_at: new Date(metadata.createdAt || Date.now()),
    };
    try {
      await this.revisions(options).insertOne(value, { session: options.session });
      return revisionFromStorage(value);
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      return this.findRevision(document.id, document.version, options);
    }
  }

  async listOperations(documentId, options = {}) {
    const filter = { ...contextScope(options), document_id: String(documentId) };
    if (Number.isFinite(Number(options.afterVersion))) filter.version = { $gt: Number(options.afterVersion) };
    if (options.status) filter.status = String(options.status);
    const limit = Math.max(1, Math.min(10_000, Number(options.limit) || 100));
    const rows = await this.operations(options).find(filter, { session: options.session })
      .sort(options.sort || { version: 1, created_at: 1 })
      .limit(limit)
      .toArray();
    return rows.map(operationFromStorage);
  }

  async operationsSince(documentId, version, options = {}) {
    return this.listOperations(documentId, { ...options, afterVersion: version });
  }

  async listRevisions(documentId, options = {}) {
    const filter = { ...contextScope(options), document_id: String(documentId) };
    const limit = Math.max(1, Math.min(10_000, Number(options.limit) || 100));
    const rows = await this.revisions(options).find(filter, { session: options.session })
      .sort(options.sort || { version: -1, created_at: -1 })
      .limit(limit)
      .toArray();
    return rows.map(revisionFromStorage);
  }

  async findRevision(documentId, version, options = {}) {
    const value = await this.revisions(options).findOne({
      ...contextScope(options),
      document_id: String(documentId),
      version: Number(version),
    }, { session: options.session });
    return revisionFromStorage(value);
  }

  async prune(documentId, options = {}) {
    const before = options.before ? new Date(options.before) : null;
    const filter = { ...contextScope(options), document_id: String(documentId) };
    if (before && !Number.isNaN(before.getTime())) filter.created_at = { $lt: before };
    const operations = options.operations === false ? { deletedCount: 0 } : await this.operations(options).deleteMany(filter, { session: options.session });
    const revisions = options.revisions === false ? { deletedCount: 0 } : await this.revisions(options).deleteMany(filter, { session: options.session });
    return { operations: Number(operations.deletedCount || 0), revisions: Number(revisions.deletedCount || 0) };
  }

  async health() {
    await requireRawMongo().ping({ database: this.database });
    return { ok: true, driver: 'rawmongo', operationsCollection: this.operationsCollection, revisionsCollection: this.revisionsCollection };
  }
}

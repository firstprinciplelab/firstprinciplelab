'use strict';

import { EditorHistoryRepository } from '../storage/EditorHistoryRepository.js';

function clone(value) {
  if (value == null) return value;
  return typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value));
}

function operationKey(operationId, options = {}) {
  return `${options.tenantId ?? options.context?.tenantId ?? '_'}:${options.workspaceId ?? options.context?.workspaceId ?? '_'}:${options.documentId ?? '_'}:${operationId}`;
}

function documentKey(documentId, options = {}) {
  return `${options.tenantId ?? options.context?.tenantId ?? '_'}:${options.workspaceId ?? options.context?.workspaceId ?? '_'}:${documentId}`;
}

export class MemoryEditorHistoryRepository extends EditorHistoryRepository {
  constructor() {
    super();
    this.operations = new Map();
    this.byDocument = new Map();
    this.revisions = new Map();
  }

  async findOperation(operationId, options = {}) {
    if (options.documentId) return clone(this.operations.get(operationKey(operationId, options)) || null);
    for (const [key, value] of this.operations) {
      if (key.endsWith(`:${operationId}`)) return clone(value);
    }
    return null;
  }

  async reserveOperation(record, options = {}) {
    const key = operationKey(record.operationId || record.id, { ...options, documentId: record.documentId });
    if (this.operations.has(key)) {
      const error = new Error('duplicate key');
      error.code = 11000;
      throw error;
    }
    const value = clone({
      ...record,
      status: record.status || 'reserved',
      leaseId: record.leaseId || null,
      leaseExpiresAt: record.leaseExpiresAt || null,
    });
    this.operations.set(key, value);
    const docKey = documentKey(record.documentId, options);
    const list = this.byDocument.get(docKey) || [];
    list.push(key);
    this.byDocument.set(docKey, list);
    return clone(value);
  }

  async claimOperation(operationId, claim = {}, options = {}) {
    const found = await this.findOperation(operationId, options);
    if (!found || found.status !== 'reserved') return null;
    const now = new Date(claim.now || Date.now()).getTime();
    const expires = found.leaseExpiresAt ? new Date(found.leaseExpiresAt).getTime() : 0;
    if (Number.isFinite(expires) && expires > now && found.leaseId !== claim.leaseId) return null;
    const key = operationKey(operationId, { ...options, documentId: found.documentId });
    const next = {
      ...found,
      leaseId: claim.leaseId || found.leaseId || null,
      leaseExpiresAt: claim.leaseExpiresAt || found.leaseExpiresAt || null,
      claimedAt: claim.claimedAt || new Date(now).toISOString(),
    };
    this.operations.set(key, next);
    return clone(next);
  }

  async completeOperation(operationId, patch = {}, options = {}) {
    const found = await this.findOperation(operationId, options);
    if (!found) return null;
    const key = operationKey(operationId, { ...options, documentId: found.documentId });
    const next = {
      ...found,
      ...clone(patch),
      status: patch.status || 'committed',
      leaseId: null,
      leaseExpiresAt: null,
    };
    this.operations.set(key, next);
    return clone(next);
  }

  async markOperationFailed(operationId, patch = {}, options = {}) {
    return this.completeOperation(operationId, { ...patch, status: patch.status || 'failed' }, options);
  }

  async saveOperation(record, options = {}) {
    return this.reserveOperation({ ...record, status: record.status || 'committed' }, options);
  }

  async saveRevision(document, metadata = {}, options = {}) {
    const key = documentKey(document.id, options);
    const list = this.revisions.get(key) || [];
    const existing = list.find((item) => Number(item.version) === Number(document.version));
    if (existing) return clone(existing);
    const revision = clone({
      id: metadata.id || `${document.id}:${document.version}`,
      documentId: document.id,
      version: document.version,
      document,
      ...metadata,
      createdAt: metadata.createdAt || new Date().toISOString(),
    });
    list.push(revision);
    list.sort((a, b) => a.version - b.version);
    this.revisions.set(key, list);
    return clone(revision);
  }

  async listOperations(documentId, options = {}) {
    const keys = this.byDocument.get(documentKey(documentId, options)) || [];
    const list = keys.map((key) => this.operations.get(key)).filter(Boolean)
      .sort((a, b) => Number(a.version || 0) - Number(b.version || 0));
    const after = Math.max(0, Number(options.afterVersion) || 0);
    const filtered = list.filter((item) => Number(item.version || 0) > after);
    const limit = Math.max(1, Number(options.limit) || 100);
    return clone(filtered.slice(0, limit));
  }

  async operationsSince(documentId, version, options = {}) {
    return this.listOperations(documentId, { ...options, afterVersion: version });
  }

  async listRevisions(documentId, options = {}) {
    const list = this.revisions.get(documentKey(documentId, options)) || [];
    const limit = Math.max(1, Number(options.limit) || 100);
    return clone(list.slice().sort((a, b) => b.version - a.version).slice(0, limit));
  }

  async findRevision(documentId, version, options = {}) {
    const list = this.revisions.get(documentKey(documentId, options)) || [];
    const found = list.find((item) => Number(item.version) === Number(version));
    return clone(found || null);
  }

  async prune(documentId, options = {}) {
    const docKey = documentKey(documentId, options);
    const before = options.before ? new Date(options.before).getTime() : Number.POSITIVE_INFINITY;
    let operations = 0;
    let revisions = 0;

    if (options.operations !== false) {
      const keys = this.byDocument.get(docKey) || [];
      const keep = [];
      for (const key of keys) {
        const record = this.operations.get(key);
        const created = new Date(record?.createdAt || 0).getTime();
        if (created < before) {
          this.operations.delete(key);
          operations++;
        } else keep.push(key);
      }
      this.byDocument.set(docKey, keep);
    }

    if (options.revisions !== false) {
      const list = this.revisions.get(docKey) || [];
      const keep = [];
      for (const revision of list) {
        const created = new Date(revision.createdAt || 0).getTime();
        if (created < before) revisions++;
        else keep.push(revision);
      }
      this.revisions.set(docKey, keep);
    }

    return { operations, revisions };
  }

  async health() {
    return { ok: true, driver: 'memory', operations: this.operations.size, revisionDocuments: this.revisions.size };
  }
}

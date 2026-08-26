'use strict';

import { createEditorDocument, normalizeEditorDocument } from '../core/Document.js';
import { applyEditorOperationDetailed, normalizeEditorOperation } from '../core/Operation.js';
import {
  EditorConflictError,
  EditorOperationInProgressError,
  EditorUnavailableError,
  versionConflict,
} from '../core/EditorError.js';
import { createEditorId } from '../core/uid.js';
import { isDuplicateKeyError, isTransactionUnavailable } from '../storage/utils.js';
import { KeyedMutex } from './KeyedMutex.js';

const FINGERPRINT_OMIT = new Set([
  'actorId',
  'clientActorId',
  'correlationId',
  'causationId',
  'timestamp',
]);

function operationScope(documentId, context) {
  return {
    documentId: String(documentId),
    tenantId: context.tenantId,
    workspaceId: context.workspaceId,
    context,
  };
}

function operationKey(documentId, context) {
  return `${context.tenantId || '_'}:${context.workspaceId || '_'}:${documentId}`;
}

function canonicalize(value, seen = new WeakSet()) {
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  if (Array.isArray(value)) {
    const out = value.map((item) => canonicalize(item, seen));
    seen.delete(value);
    return out;
  }

  const out = Object.create(null);
  for (const key of Object.keys(value).sort()) {
    if (FINGERPRINT_OMIT.has(key) || value[key] === undefined) continue;
    out[key] = canonicalize(value[key], seen);
  }
  seen.delete(value);
  return out;
}

function operationFingerprint(operation) {
  return JSON.stringify(canonicalize(operation));
}

function leaseExpiry(value) {
  if (!value) return 0;
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function recentOperationIds(document) {
  return Array.isArray(document?.__editorInternal?.recentOperationIds)
    ? document.__editorInternal.recentOperationIds.map(String)
    : [];
}

function operationResult(document, operation, applied, options = {}) {
  return {
    document: normalizeEditorDocument(document, options.schema, { migrate: false }),
    operation,
    inverse: applied?.inverse || null,
    touchedBlockIds: applied?.touchedBlockIds || [],
    duplicate: options.duplicate === true,
    recovered: options.recovered === true,
    atomic: options.atomic === true,
    warnings: options.warnings || [],
  };
}

export class EditorUnitOfWork {
  constructor(options = {}) {
    if (!options.repository) throw new Error('[editor.uow] repository is required');
    if (!options.schema) throw new Error('[editor.uow] schema is required');
    this.repository = options.repository;
    this.history = options.history || null;
    this.outbox = options.outbox || null;
    this.schema = options.schema;
    this.config = options.config || {};
    this.logger = options.logger || console;
    this.mutex = options.mutex || new KeyedMutex();
  }

  async commit(documentId, operation, context = {}) {
    const id = String(documentId || operation?.documentId || '').trim();
    if (!id) throw new Error('[editor.uow] document id is required');

    const op = normalizeEditorOperation({
      ...operation,
      documentId: id,
      clientActorId: operation?.clientActorId || operation?.actorId || null,
      actorId: context.actorId || null,
      correlationId: operation?.correlationId || context.correlationId || null,
      causationId: operation?.causationId || context.causationId || null,
    });
    this.schema.security.assertOperation(op);

    const leaseMs = Math.max(1_000, Number(this.config.persistence?.operationLeaseMs) || 30_000);
    const claimedAt = new Date().toISOString();
    const lease = {
      leaseId: createEditorId('lease'),
      claimedAt,
      leaseExpiresAt: new Date(Date.parse(claimedAt) + leaseMs).toISOString(),
      leaseMs,
    };

    return this.mutex.run(operationKey(id, context), async () => {
      try {
        const persistence = this.config.persistence || {};
        const canTransact = persistence.atomic !== false && this.repository.supportsTransactions !== false
          && typeof this.repository.withTransaction === 'function';

        if (canTransact) {
          try {
            return await this.repository.withTransaction(
              (transaction) => this._commitInside(id, op, context, {
                session: transaction?.session || null,
                atomic: transaction?.atomic !== false,
                ...lease,
              }),
              { retries: persistence.transactionRetries || 0 },
            );
          } catch (error) {
            if (!isTransactionUnavailable(error) || persistence.allowTransactionFallback === false) throw error;
            this.logger?.warn?.('[editor.uow] transaction unavailable; using recoverable CAS fallback', { error: error?.message });
          }
        }

        return await this._commitInside(id, op, context, { session: null, atomic: false, ...lease });
      } catch (error) {
        // A stale reservation that deterministically conflicts must not remain in
        // an endless recoverable state. This update is intentionally outside a
        // failed transaction; for a newly rolled-back reservation it is a no-op.
        if (error?.code === 'EDITOR_VERSION_CONFLICT') {
          try {
            await this.history?.markOperationFailed?.(op.id, {
              error: typeof error.toJSON === 'function'
                ? error.toJSON({ includeDetails: true })
                : { code: error.code, message: error.message },
            }, operationScope(id, context));
          } catch (historyError) {
            this.logger?.warn?.('[editor.uow] failed to persist conflict outcome', {
              operationId: op.id,
              error: historyError?.message,
            });
          }
        }
        throw error;
      }
    });
  }

  _assertSameOperation(existing, incoming, context) {
    if (existing.actorId != null && context.actorId != null && String(existing.actorId) !== String(context.actorId)) {
      throw new EditorConflictError('The operation id is already owned by a different actor.', {
        code: 'EDITOR_OPERATION_ID_REUSED',
        retryable: false,
        details: { operationId: incoming.id },
      });
    }

    if (!existing.operation) return incoming;
    const persisted = normalizeEditorOperation({
      ...existing.operation,
      id: existing.operationId || existing.id || incoming.id,
      documentId: existing.documentId || incoming.documentId,
      actorId: existing.actorId ?? existing.operation.actorId ?? null,
    });

    if (operationFingerprint(persisted) !== operationFingerprint(incoming)) {
      throw new EditorConflictError('The operation id was reused with a different payload.', {
        code: 'EDITOR_OPERATION_ID_REUSED',
        retryable: false,
        details: {
          operationId: incoming.id,
          existingType: persisted.type,
          incomingType: incoming.type,
        },
      });
    }

    return persisted;
  }

  async _resolveExisting(existing, documentId, incomingOperation, context, transaction) {
    const scope = {
      ...operationScope(documentId, context),
      session: transaction.session,
      includeInternal: true,
    };
    const operation = this._assertSameOperation(existing, incomingOperation, context);
    const current = await this.repository.find(documentId, scope);

    if (existing.status === 'committed') {
      if (!current) {
        throw new EditorUnavailableError('The operation ledger is committed but the editor document is unavailable.', {
          code: 'EDITOR_COMMITTED_DOCUMENT_MISSING',
          details: { operationId: operation.id, documentId },
        });
      }
      return {
        kind: 'result',
        result: operationResult(current, operation, existing, {
          schema: this.schema,
          duplicate: true,
          atomic: transaction.atomic,
        }),
      };
    }

    if (current && recentOperationIds(current).includes(operation.id)) {
      const warnings = await this._runFinalization(current, operation, context, scope, existing, transaction);
      return {
        kind: 'result',
        result: operationResult(current, operation, existing, {
          schema: this.schema,
          duplicate: true,
          recovered: true,
          atomic: transaction.atomic,
          warnings,
        }),
      };
    }

    if (existing.status === 'failed') {
      if (existing.error?.code === 'EDITOR_VERSION_CONFLICT') {
        throw new EditorConflictError(existing.error.message || 'Editor version conflict.', {
          code: 'EDITOR_VERSION_CONFLICT',
          serverVersion: existing.error.serverVersion,
          details: existing.error.details,
        });
      }
      throw new EditorConflictError(existing.error?.message || 'The operation previously failed.', {
        code: existing.error?.code || 'EDITOR_OPERATION_PREVIOUSLY_FAILED',
        retryable: false,
        details: { operationId: operation.id, error: existing.error || null },
      });
    }

    const now = Date.now();
    const expiresAt = leaseExpiry(existing.leaseExpiresAt);
    if (expiresAt > now) {
      throw new EditorOperationInProgressError('An operation with this id is already being processed.', {
        details: {
          operationId: operation.id,
          status: existing.status,
          retryAfterMs: expiresAt - now,
        },
      });
    }

    const claimed = await this.history?.claimOperation?.(operation.id, {
      leaseId: transaction.leaseId,
      leaseExpiresAt: transaction.leaseExpiresAt,
      claimedAt: transaction.claimedAt,
      now: new Date(now).toISOString(),
    }, scope);

    if (!claimed) {
      throw new EditorOperationInProgressError('The stale operation was claimed by another worker.', {
        details: { operationId: operation.id, status: existing.status },
      });
    }

    return { kind: 'resume', operation, record: claimed };
  }

  async _commitInside(documentId, incomingOperation, context, transaction = {}) {
    const scope = {
      ...operationScope(documentId, context),
      session: transaction.session || null,
      includeInternal: true,
    };

    let operation = incomingOperation;
    let resumed = false;
    const existing = await this.history?.findOperation?.(operation.id, scope);
    if (existing) {
      const resolution = await this._resolveExisting(existing, documentId, operation, context, transaction);
      if (resolution.kind === 'result') return resolution.result;
      operation = resolution.operation;
      resumed = true;
    }

    let current = await this.repository.find(documentId, scope);
    if (!current) {
      const initial = createEditorDocument({
        id: documentId,
        tenantId: context.tenantId,
        workspaceId: context.workspaceId,
      }, this.schema, context);
      try {
        current = await this.repository.create(initial, { ...scope, returnExisting: true });
      } catch (error) {
        if (!isDuplicateKeyError(error)) throw error;
        current = await this.repository.find(documentId, scope);
        if (!current) throw error;
      }
    }

    // This protects recovery even when an external operator pruned a ledger row
    // after the document commit but before a client retry.
    if (recentOperationIds(current).includes(operation.id)) {
      const warnings = await this._runFinalization(current, operation, context, scope, existing || {}, transaction);
      return operationResult(current, operation, existing || {}, {
        schema: this.schema,
        duplicate: true,
        recovered: true,
        atomic: transaction.atomic,
        warnings,
      });
    }

    const normalizedCurrent = normalizeEditorDocument(current, this.schema, {
      tenantId: context.tenantId,
      workspaceId: context.workspaceId,
    });
    const applied = applyEditorOperationDetailed(normalizedCurrent, operation, this.schema);
    const next = applied.document;

    if (!resumed && this.history?.reserveOperation) {
      const reservation = {
        id: operation.id,
        operationId: operation.id,
        documentId,
        tenantId: context.tenantId,
        workspaceId: context.workspaceId,
        type: operation.type,
        actorId: context.actorId || null,
        clientId: operation.clientId,
        clientSequence: operation.clientSequence,
        baseVersion: normalizedCurrent.version,
        version: null,
        status: 'reserved',
        operation,
        leaseId: transaction.leaseId,
        leaseExpiresAt: transaction.leaseExpiresAt,
        claimedAt: transaction.claimedAt,
        createdAt: new Date(operation.timestamp || Date.now()).toISOString(),
      };

      try {
        await this.history.reserveOperation(reservation, scope);
      } catch (error) {
        if (!isDuplicateKeyError(error)) throw error;
        const duplicate = await this.history.findOperation(operation.id, scope);
        if (duplicate) {
          const resolution = await this._resolveExisting(duplicate, documentId, operation, context, transaction);
          if (resolution.kind === 'result') return resolution.result;
          operation = resolution.operation;
          resumed = true;
        } else {
          throw error;
        }
      }
    }

    let committed = await this.repository.compareAndSwap(next, normalizedCurrent.version, {
      ...scope,
      operationId: operation.id,
      recentOperationIds: this.config.persistence?.recentOperationIds,
    });
    let recoveredConcurrentCommit = false;

    if (!committed) {
      const server = await this.repository.find(documentId, scope);
      if (server && recentOperationIds(server).includes(operation.id)) {
        committed = server;
        recoveredConcurrentCommit = true;
      } else {
        throw versionConflict(operation.baseVersion ?? normalizedCurrent.version, server?.version ?? normalizedCurrent.version, {
          details: { operationId: operation.id, documentId },
        });
      }
    }

    const warnings = await this._runFinalization(committed, operation, context, scope, applied, transaction);
    return operationResult(committed, operation, applied, {
      schema: this.schema,
      duplicate: recoveredConcurrentCommit,
      recovered: resumed || recoveredConcurrentCommit,
      atomic: transaction.atomic,
      warnings,
    });
  }

  async _runFinalization(document, operation, context, scope, applied = {}, transaction = {}) {
    if (transaction.atomic) {
      await this._finalizeCommitted(document, operation, context, scope, applied);
      return [];
    }

    try {
      await this._finalizeCommitted(document, operation, context, scope, applied);
      return [];
    } catch (error) {
      this.logger?.error?.('[editor.uow] post-commit persistence degraded', {
        documentId: document.id,
        operationId: operation.id,
        error: error?.message,
      });
      return [{ code: 'EDITOR_POST_COMMIT_DEGRADED', message: error?.message || String(error) }];
    }
  }

  async _finalizeCommitted(document, operation, context, scope, applied = {}) {
    const revisionEnabled = this.config.revisions?.enabled !== false;
    const snapshotEvery = Math.max(0, Number(this.config.revisions?.snapshotEvery) || 0);
    const shouldSnapshot = revisionEnabled
      && snapshotEvery > 0
      && document.version > 0
      && document.version % snapshotEvery === 0;

    if (shouldSnapshot) {
      await this.history?.saveRevision?.(document, {
        id: createEditorId('rev'),
        reason: 'snapshot',
        operationId: operation.id,
        actorId: context.actorId || null,
      }, scope);
    }

    if (this.config.outbox?.enabled !== false) {
      await this.outbox?.enqueue?.({
        id: createEditorId('outbox'),
        event: 'editor:document:updated',
        documentId: document.id,
        operationId: operation.id,
        tenantId: context.tenantId,
        workspaceId: context.workspaceId,
        payload: {
          documentId: document.id,
          version: document.version,
          operation,
          actorId: context.actorId || null,
          tenantId: context.tenantId || null,
          workspaceId: context.workspaceId || null,
        },
      }, scope);
    }

    await this.history?.completeOperation?.(operation.id, {
      status: 'committed',
      version: document.version,
      inverse: applied.inverse || null,
      touchedBlockIds: applied.touchedBlockIds || [],
      result: { documentId: document.id, version: document.version },
    }, scope);
  }
}

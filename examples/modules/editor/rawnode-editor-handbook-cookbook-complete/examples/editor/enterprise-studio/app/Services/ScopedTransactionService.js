'use strict';

import { RebaseEngine, EditorTransaction } from '../Editor/EnterpriseSource.js';
import { currentEditorScope } from './EditorScope.js';

const APPLICATION_OPERATION_TYPES = new Set(['document.title', 'document.replace']);

function splitOperations(input) {
  const standard = [];
  const application = [];
  for (const operation of input.operations || []) {
    if (APPLICATION_OPERATION_TYPES.has(operation?.type)) application.push(operation);
    else standard.push(operation);
  }
  return { standard, application };
}

function applyApplicationOperations(document, operations, current) {
  let next = document;
  for (const operation of operations) {
    if (operation.type === 'document.title') {
      next = { ...next, title: String(operation.title ?? '').slice(0, 512) };
      continue;
    }
    if (operation.type === 'document.replace') {
      const replacement = operation.document;
      if (!replacement || typeof replacement !== 'object') {
        throw Object.assign(new Error('Replacement document is required.'), { code: 'ERR_EDITOR_TRANSACTION' });
      }
      next = {
        ...replacement,
        id: current.id,
        tenantId: current.tenantId,
        workspaceId: current.workspaceId,
      };
    }
  }
  return next;
}

export default class ScopedTransactionService {
  constructor({ documents, history, events }) {
    this.documents = documents;
    this.history = history;
    this.events = events;
    this.rebase = new RebaseEngine();
  }

  async commit(documentId, input) {
    const scope = currentEditorScope();
    const current = await this.documents.get(documentId);
    if (!current) throw Object.assign(new Error('Document not found.'), { code: 'EDITOR_NOT_FOUND', statusCode: 404 });

    const source = { ...input, id: String(input?.id || '') };
    const { standard, application } = splitOperations(source);
    let transaction = EditorTransaction.from({ ...source, operations: standard });
    let rebased = false;

    if (transaction.baseVersion !== current.version) {
      if (application.some((operation) => operation.type === 'document.replace')) {
        throw Object.assign(new Error('A whole-document replacement cannot be rebased safely.'), {
          code: 'EDITOR_VERSION_CONFLICT',
          statusCode: 409,
          retryable: true,
          details: { clientVersion: transaction.baseVersion, serverVersion: current.version },
        });
      }
      const remote = await this.since(documentId, transaction.baseVersion);
      transaction = EditorTransaction.from(this.rebase.rebase(transaction.toJSON(), remote.transactions));
      rebased = true;
    }

    let next = transaction.apply(current);
    next = applyApplicationOperations(next, application, current);
    next = {
      ...next,
      id: current.id,
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
      version: current.version + 1,
      updatedAt: new Date().toISOString(),
    };

    const saved = await this.documents.put(next, {
      expectedVersion: current.version,
      operationId: transaction.id,
    });
    if (!saved) {
      throw Object.assign(new Error('Canonical document version changed.'), {
        code: 'EDITOR_VERSION_CONFLICT',
        statusCode: 409,
        retryable: true,
      });
    }

    const committed = {
      ...source,
      baseVersion: transaction.baseVersion,
      operations: [...transaction.operations, ...application],
      rebase: transaction.toJSON().rebase,
    };
    await this.history.saveOperation({
      ...committed,
      operationId: transaction.id,
      documentId,
      version: saved.version,
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
      actorId: scope.actorId,
    }, { context: scope, tenantId: scope.tenantId, workspaceId: scope.workspaceId });
    await this.events?.emit?.('editor.transaction.committed', {
      documentId,
      transaction: committed,
      version: saved.version,
      scope,
    });
    return { transaction: committed, version: saved.version, rebased };
  }

  async since(documentId, version) {
    const scope = currentEditorScope();
    const transactions = await this.history.operationsSince(documentId, version, {
      context: scope,
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
    });
    return {
      transactions: transactions.map((row) => ({ ...(row.operation || row), version: row.version })),
      version: Math.max(Number(version) || 0, ...transactions.map((row) => Number(row.version) || 0)),
    };
  }
}

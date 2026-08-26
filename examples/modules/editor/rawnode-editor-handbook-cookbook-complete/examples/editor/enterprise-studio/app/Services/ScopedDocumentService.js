'use strict';

import { currentEditorScope, editorRepositoryOptions } from './EditorScope.js';

function enforceScope(document, scope) {
  if (!document) return null;
  if (document.tenantId != null && String(document.tenantId) !== scope.tenantId) {
    throw Object.assign(new Error('Cross-tenant Editor document access denied.'), {
      code: 'EDITOR_TENANT_MISMATCH',
      statusCode: 403,
    });
  }
  if (document.workspaceId != null && String(document.workspaceId) !== scope.workspaceId) {
    throw Object.assign(new Error('Cross-workspace Editor document access denied.'), {
      code: 'EDITOR_WORKSPACE_MISMATCH',
      statusCode: 403,
    });
  }
  return {
    ...document,
    tenantId: scope.tenantId,
    workspaceId: scope.workspaceId,
  };
}

export default class ScopedDocumentService {
  constructor(repository) {
    if (!repository) throw new TypeError('ScopedDocumentService requires editor.repository.');
    this.repository = repository;
  }

  async get(id) {
    const scope = currentEditorScope();
    return enforceScope(await this.repository.find(String(id), editorRepositoryOptions()), scope);
  }

  async create(value) {
    const scope = currentEditorScope();
    const document = enforceScope(value, scope);
    return this.repository.create(document, editorRepositoryOptions({ returnExisting: false }));
  }

  async put(value, options = {}) {
    const scope = currentEditorScope();
    const document = enforceScope(value, scope);
    const repositoryOptions = editorRepositoryOptions({
      operationId: options.operationId,
      signal: options.signal,
    });
    if (options.expectedVersion != null) {
      return this.repository.compareAndSwap(document, Number(options.expectedVersion), repositoryOptions);
    }
    return this.repository.save(document, repositoryOptions);
  }

  async list(options = {}) {
    const scope = currentEditorScope();
    const rows = await this.repository.list(editorRepositoryOptions(options));
    return rows.map((document) => enforceScope(document, scope));
  }
}

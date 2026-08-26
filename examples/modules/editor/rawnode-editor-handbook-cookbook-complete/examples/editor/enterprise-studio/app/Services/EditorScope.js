'use strict';

import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();

export class EditorScopeError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'EditorScopeError';
    this.code = options.code || 'EDITOR_SCOPE_INVALID';
    this.statusCode = options.statusCode || 400;
    this.details = options.details || null;
  }
}

function required(value, field) {
  const normalized = value == null ? '' : String(value).trim();
  if (!normalized) {
    throw new EditorScopeError(`${field} is required for Editor access.`, {
      code: `EDITOR_${field.replace(/Id$/, '').toUpperCase()}_REQUIRED`,
      details: { field },
    });
  }
  return normalized;
}

export function normalizeEditorScope(input = {}) {
  const actor = input.actor || input.user || null;
  return Object.freeze({
    tenantId: required(input.tenantId ?? input.tenant?.id, 'tenantId'),
    workspaceId: required(input.workspaceId ?? input.workspace?.id, 'workspaceId'),
    actor,
    actorId: input.actorId == null
      ? (actor?.id ?? actor?._id ?? actor?.userId ?? null)
      : String(input.actorId),
    requestId: input.requestId == null ? null : String(input.requestId),
    transport: input.transport || 'application',
    signal: input.signal || null,
  });
}

export function runInEditorScope(input, callback) {
  if (typeof callback !== 'function') throw new TypeError('runInEditorScope() requires a callback.');
  return storage.run(normalizeEditorScope(input), callback);
}

export function currentEditorScope(options = {}) {
  const scope = storage.getStore();
  if (scope) return scope;
  if (options.required === false) return null;
  throw new EditorScopeError('Editor tenant/workspace scope is unavailable.', {
    code: 'EDITOR_SCOPE_UNAVAILABLE',
    statusCode: 500,
  });
}

export function editorRepositoryOptions(extra = {}) {
  const scope = currentEditorScope();
  return {
    ...extra,
    tenantId: scope.tenantId,
    workspaceId: scope.workspaceId,
    context: scope,
    signal: extra.signal || scope.signal,
  };
}

export default {
  EditorScopeError,
  normalizeEditorScope,
  runInEditorScope,
  currentEditorScope,
  editorRepositoryOptions,
};

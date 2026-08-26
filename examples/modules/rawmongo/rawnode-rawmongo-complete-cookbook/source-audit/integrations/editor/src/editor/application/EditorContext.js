'use strict';

import { EditorAuthenticationError, EditorValidationError } from '../core/EditorError.js';

function identity(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') return String(value);
  return value.id != null ? String(value.id) : (value._id != null ? String(value._id) : null);
}

export function createEditorContext(input = {}, options = {}) {
  const actor = input.actor || input.user || null;
  const context = {
    actor,
    user: input.user || actor || null,
    actorId: identity(input.actorId ?? actor),
    tenantId: identity(input.tenantId ?? input.tenant),
    workspaceId: identity(input.workspaceId ?? input.workspace ?? input.teamId ?? input.team),
    sessionId: identity(input.sessionId ?? input.session?.id),
    requestId: identity(input.requestId),
    traceId: identity(input.traceId),
    correlationId: identity(input.correlationId),
    causationId: identity(input.causationId),
    transport: String(input.transport || options.transport || 'internal'),
    ip: input.ip ? String(input.ip) : null,
    userAgent: input.userAgent ? String(input.userAgent) : null,
    roles: Array.isArray(input.roles) ? input.roles.map(String) : [],
    permissions: Array.isArray(input.permissions) ? input.permissions.map(String) : [],
    signal: input.signal || null,
    metadata: input.metadata && typeof input.metadata === 'object' ? input.metadata : null,
  };

  if (options.requireAuthentication && !context.actorId) {
    throw new EditorAuthenticationError('Authentication is required to access the editor.');
  }
  if (options.tenancyRequired && !context.tenantId) {
    throw new EditorValidationError('A tenant context is required for this editor operation.', {
      code: 'EDITOR_TENANT_REQUIRED',
      statusCode: 400,
    });
  }
  return Object.freeze(context);
}

export function editorContextKey(context = {}) {
  return [context.tenantId || '_', context.workspaceId || '_', context.actorId || '_'].join(':');
}

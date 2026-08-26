'use strict';

import { createEditorContext } from 'rawnode/editor';

export function editorContextFromTrustedRequest(req) {
  const actor = req.user;
  const tenantId = req.tenant?.id;
  const workspaceId = req.workspace?.id;
  if (!actor || !tenantId || !workspaceId) throw new Error('Trusted actor, tenant, and workspace middleware must run before Editor handlers.');
  return createEditorContext({
    actor,
    user: actor,
    actorId: actor.id,
    tenantId,
    workspaceId,
    requestId: req.id,
    traceId: req.traceId,
    transport: 'http',
    signal: req.signal,
  });
}

export function editorRoom(documentId, context) {
  return `editor:${encodeURIComponent(context.tenantId)}:${encodeURIComponent(context.workspaceId)}:${encodeURIComponent(documentId)}`;
}

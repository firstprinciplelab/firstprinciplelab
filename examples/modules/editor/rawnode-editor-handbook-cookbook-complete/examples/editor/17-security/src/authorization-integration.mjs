'use strict';

import { EDITOR_ACTIONS, EditorAuthorizer } from 'rawnode/editor';

export function createApplicationEditorAuthorizer(app) {
  const access = app.resolve('access');
  const auth = app.resolve('auth');
  return new EditorAuthorizer({
    defaultAuthorization: 'deny',
    access,
    gate: app.resolve('auth.gate') || auth?.gate?.(),
    policy: async (action, resource, context) => {
      const actor = context.actor || context.user;
      if (!actor) return false;
      const tenantId = resource?.tenantId || context.tenantId;
      if (tenantId && String(tenantId) !== String(context.tenantId || '')) return false;
      return null;
    },
  });
}

export const editorAbilities = Object.freeze([
  EDITOR_ACTIONS.VIEW,
  EDITOR_ACTIONS.CREATE,
  EDITOR_ACTIONS.UPDATE,
  EDITOR_ACTIONS.DELETE,
  EDITOR_ACTIONS.PUBLISH,
  EDITOR_ACTIONS.HISTORY_VIEW,
  EDITOR_ACTIONS.HISTORY_RESTORE,
  EDITOR_ACTIONS.COLLABORATION_JOIN,
  EDITOR_ACTIONS.COMMENT_MODERATE,
  EDITOR_ACTIONS.ADMIN,
]);

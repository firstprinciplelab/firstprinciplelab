'use strict';

import { EditorAuthorizationError } from '../core/EditorError.js';

export const EDITOR_ACTIONS = Object.freeze({
  VIEW: 'editor.document.view',
  CREATE: 'editor.document.create',
  UPDATE: 'editor.document.update',
  DELETE: 'editor.document.delete',
  PUBLISH: 'editor.document.publish',
  HISTORY_VIEW: 'editor.history.view',
  HISTORY_RESTORE: 'editor.history.restore',
  COLLABORATION_JOIN: 'editor.collaboration.join',
  COMMENT_MODERATE: 'editor.comment.moderate',
  ADMIN: 'editor.admin',
});

function decisionValue(value) {
  if (value === true || value === false) return value;
  if (value && typeof value.allowed === 'boolean') return value.allowed;
  if (value && typeof value.ok === 'boolean') return value.ok;
  return null;
}

export class EditorAuthorizer {
  constructor(options = {}) {
    this.defaultDecision = options.defaultDecision || options.defaultAuthorization || 'allow';
    this.access = options.access || null;
    this.gate = options.gate || null;
    this.policy = options.policy || null;
    this.logger = options.logger || console;
  }

  async allows(action, resource, context = {}) {
    if (typeof this.policy === 'function') {
      const result = decisionValue(await this.policy(action, resource, context));
      if (result !== null) return result;
    }

    if (context.actor && typeof context.actor.can === 'function') {
      const result = decisionValue(await context.actor.can(action, resource, context));
      if (result !== null) return result;
    }

    const access = this.access;
    for (const method of ['allows', 'can', 'check']) {
      if (typeof access?.[method] === 'function') {
        const result = decisionValue(await access[method](context.actor || context.actorId, action, resource, context));
        if (result !== null) return result;
      }
    }

    const gate = this.gate;
    for (const method of ['allows', 'check', 'can']) {
      if (typeof gate?.[method] === 'function') {
        const result = decisionValue(await gate[method](action, resource, context.actor || context.user, context));
        if (result !== null) return result;
      }
    }

    return this.defaultDecision !== 'deny';
  }

  async authorize(action, resource, context = {}) {
    const allowed = await this.allows(action, resource, context);
    if (allowed) return true;
    throw new EditorAuthorizationError(`Not authorized to perform "${action}".`, {
      details: {
        action,
        documentId: resource?.id || resource?.documentId || null,
      },
    });
  }
}

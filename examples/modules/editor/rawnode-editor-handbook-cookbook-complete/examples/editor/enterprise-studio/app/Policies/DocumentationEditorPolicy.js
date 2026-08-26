'use strict';

const ABILITY_BY_ACTION = Object.freeze({
  'editor.read': 'editor.read',
  'editor.update': 'editor.update',
  'editor.restore': 'editor.restore',
  'comment.create': 'editor.comment.create',
  'comment.reply': 'editor.comment.reply',
  'comment.resolve': 'editor.comment.resolve',
});

function allowed(response) {
  if (response === true) return true;
  if (!response) return false;
  if (typeof response.allowed === 'boolean') return response.allowed;
  if (typeof response.authorized === 'boolean') return response.authorized;
  if (typeof response.ok === 'boolean') return response.ok;
  return false;
}

export default class DocumentationEditorPolicy {
  constructor(access) { this.access = access; }

  async authorize(action, actor, resource = {}, scope = {}) {
    if (!actor) return false;
    const ability = action.startsWith('workflow.')
      ? `editor.${action}`
      : (ABILITY_BY_ACTION[action] || action);
    const subject = {
      ...resource,
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
    };

    if (typeof this.access?.authorize === 'function') {
      return allowed(await this.access.authorize(actor, ability, subject, { scope }));
    }
    if (typeof this.access?.allows === 'function') {
      return allowed(await this.access.allows(actor, ability, subject, { scope }));
    }
    if (typeof this.access?.can === 'function') {
      return allowed(await this.access.can(actor, ability, subject, { scope }));
    }
    if (typeof actor.can === 'function') return allowed(await actor.can(ability, subject));
    return false;
  }
}

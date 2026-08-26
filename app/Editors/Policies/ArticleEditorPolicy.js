'use strict';
export default class ArticleEditorPolicy {
  async view(context = {}) { return !!context.actorId; }
  async update(context = {}) { return !!context.actorId && context.member !== false; }
  async comment(context = {}) { return !!context.actorId && context.member !== false; }
  async publish(context = {}) { return Array.isArray(context.roles) && context.roles.some((role) => ['editor', 'publisher', 'admin'].includes(role)); }
}

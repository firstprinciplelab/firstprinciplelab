'use strict';

import EditorCommentThread from './EditorCommentThread.js';
import EditorMentionResolver from './EditorMentionResolver.js';
import { EditorCommentError } from '../errors/EditorStudioError.js';

export class EditorCommentService {
  constructor(options = {}) { this.repository = options.repository; this.mentions = options.mentions || new EditorMentionResolver(); this.events = options.events || null; this.maxBytes = Number(options.maxBytes) || 64 * 1024; }
  async create(input = {}, context = {}) {
    assertBody(input.body, this.maxBytes);
    const mentions = await this.mentions.resolve(input.body, context);
    const thread = new EditorCommentThread({ documentId: input.documentId, tenantId: context.tenantId, workspaceId: context.workspaceId, anchor: input.anchor, participants: [context.actorId, ...mentions.map((item) => item.id)].filter(Boolean), messages: [{ body: input.body, authorId: context.actorId, mentions: mentions.map((item) => item.id || item.handle) }], metadata: input.metadata });
    const saved = await this.repository.save(thread, { allowFilesystem: context.allowFilesystem });
    await this.emit('editor:comment:created', projection(saved));
    return saved;
  }
  async reply(id, body, context = {}) { assertBody(body, this.maxBytes); const current = await this.repository.find(id, context); if (!current) throw new EditorCommentError(`Comment thread [${id}] was not found.`, { code: 'EDITOR_COMMENT_NOT_FOUND', statusCode: 404 }); const mentions = await this.mentions.resolve(body, context); const saved = await this.repository.save(current.reply({ body, authorId: context.actorId, mentions: mentions.map((item) => item.id || item.handle) }), { allowFilesystem: context.allowFilesystem }); await this.emit('editor:comment:replied', projection(saved)); return saved; }
  async resolve(id, context = {}) { return this.transition(id, 'resolved', context); }
  async reopen(id, context = {}) { return this.transition(id, 'open', context); }
  async transition(id, state, context = {}) { const current = await this.repository.find(id, context); if (!current) throw new EditorCommentError(`Comment thread [${id}] was not found.`, { code: 'EDITOR_COMMENT_NOT_FOUND', statusCode: 404 }); const saved = await this.repository.save(current.transition(state, context.actorId), { allowFilesystem: context.allowFilesystem }); await this.emit(`editor:comment:${state}`, projection(saved)); return saved; }
  list(documentId, options = {}) { return this.repository.list(documentId, options); }
  find(id, options = {}) { return this.repository.find(id, options); }
  async emit(event, payload) { try { if (this.events?.dispatchDeferred) this.events.dispatchDeferred(event, payload); else if (this.events?.dispatch) await this.events.dispatch(event, payload); else this.events?.emit?.(event, payload); } catch {} }
}
function assertBody(body, maxBytes) { const text = String(body || '').trim(); if (!text) throw new EditorCommentError('Comment body is required.'); const bytes = Buffer.byteLength(text); if (bytes > maxBytes) throw new EditorCommentError('Comment body exceeds the configured byte limit.', { code: 'EDITOR_COMMENT_BYTES_EXCEEDED', details: { bytes, maxBytes } }); }
function projection(thread) { return { threadId: thread.id, documentId: thread.documentId, state: thread.state, tenantId: thread.tenantId, workspaceId: thread.workspaceId, updatedAt: thread.updatedAt, messageCount: thread.messages.length }; }
export default EditorCommentService;

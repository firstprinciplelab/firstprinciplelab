'use strict';

import { randomUUID } from 'node:crypto';
import EditorCommentAnchor from './EditorCommentAnchor.js';
import { deepFreeze } from '../support/index.js';
import { EditorCommentError } from '../errors/EditorStudioError.js';

export class EditorCommentThread {
  constructor(input = {}) {
    if (!input.documentId) throw new EditorCommentError('Editor comment thread requires documentId.');
    this.id = String(input.id || `comment_${randomUUID()}`);
    this.documentId = String(input.documentId);
    this.tenantId = input.tenantId == null ? null : String(input.tenantId);
    this.workspaceId = input.workspaceId == null ? null : String(input.workspaceId);
    this.anchor = EditorCommentAnchor.create(input.anchor || { type: 'document' });
    this.state = String(input.state || 'open');
    if (!['open', 'resolved', 'archived'].includes(this.state)) throw new EditorCommentError(`Invalid comment thread state [${this.state}].`);
    this.participants = Object.freeze(Array.from(new Set((input.participants || []).map(String))));
    this.messages = Object.freeze((input.messages || []).map(normalizeMessage));
    this.createdAt = String(input.createdAt || new Date().toISOString());
    this.updatedAt = String(input.updatedAt || this.createdAt);
    this.resolvedAt = input.resolvedAt == null ? null : String(input.resolvedAt);
    this.resolvedBy = input.resolvedBy == null ? null : String(input.resolvedBy);
    this.metadata = deepFreeze({ ...(input.metadata || {}) });
    Object.freeze(this);
  }
  static create(input) { return input instanceof EditorCommentThread ? input : new EditorCommentThread(input); }
  reply(message) { return new EditorCommentThread({ ...this.toJSON(), messages: [...this.messages, normalizeMessage(message)], participants: [...this.participants, message.authorId].filter(Boolean), updatedAt: new Date().toISOString() }); }
  transition(state, actorId = null) { const next = String(state); return new EditorCommentThread({ ...this.toJSON(), state: next, updatedAt: new Date().toISOString(), resolvedAt: next === 'resolved' ? new Date().toISOString() : null, resolvedBy: next === 'resolved' ? actorId : null }); }
  toJSON() { return { id: this.id, documentId: this.documentId, tenantId: this.tenantId, workspaceId: this.workspaceId, anchor: this.anchor.toJSON(), state: this.state, participants: this.participants, messages: this.messages, createdAt: this.createdAt, updatedAt: this.updatedAt, resolvedAt: this.resolvedAt, resolvedBy: this.resolvedBy, metadata: this.metadata }; }
}
function normalizeMessage(input = {}) { const body = String(input.body || input.text || '').trim(); if (!body) throw new EditorCommentError('Editor comment message body is required.'); return deepFreeze({ id: String(input.id || `msg_${randomUUID()}`), authorId: input.authorId == null ? null : String(input.authorId), body, mentions: Object.freeze((input.mentions || []).map(String)), createdAt: String(input.createdAt || new Date().toISOString()), metadata: { ...(input.metadata || {}) } }); }
export default EditorCommentThread;

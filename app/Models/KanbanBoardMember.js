// app/Models/KanbanBoardMember.js
'use strict';

import { Model, ObjectId } from '#rawmongo';
import KanbanBoard from './KanbanBoard.js';

const ROLES = ['owner', 'manager', 'editor', 'member', 'viewer'];
const STATUSES = ['pending', 'accepted', 'declined', 'revoked'];

const KanbanBoardMemberSchema = Object.freeze({
  board_id: { type: ObjectId, ref: KanbanBoard, required: true },
  user_id: { type: String, required: true, trim: true },
  role: { type: String, enum: ROLES, default: 'member' },
  status: { type: String, enum: STATUSES, default: 'pending' },
  invited_by: { type: String, default: '' },
  invited_at: { type: Date, default: () => new Date() },
  responded_at: { type: Date, default: null },
  accepted_at: { type: Date, default: null },
  revoked_at: { type: Date, default: null },
  permissions: { type: Object, default: () => ({}) },
  active: { type: Boolean, default: true },
  metadata: { type: Object, default: () => ({}) },
});

export class KanbanBoardMember extends Model {
  static schema = KanbanBoardMemberSchema;
  static timestamps = true;
  static strict = true;
  static get collectionName() { return 'kanban_workspace_members'; }

  static active() { return this.query().where('active', true); }
  static accepted() { return this.active().where('status', 'accepted'); }
  static pending() { return this.active().where('status', 'pending'); }
  static forBoard(boardOrId) { return this.active().where('board_id', idOf(boardOrId)); }
  static forUser(userId) { return this.active().where('user_id', String(userId || '')); }

  static async membership(boardOrId, userId, { includePending = false } = {}) {
    let query = this.forBoard(boardOrId).where('user_id', String(userId || ''));
    if (!includePending) query = query.where('status', 'accepted');
    return query.first();
  }

  static async isMember(boardOrId, userId) {
    return !!(await this.membership(boardOrId, userId));
  }

  board() { return this.belongsTo(KanbanBoard, 'board_id'); }

  accept() {
    const now = new Date();
    return this.set('status', 'accepted').set('responded_at', now).set('accepted_at', now).set('revoked_at', null).set('active', true);
  }

  decline() { return this.set('status', 'declined').set('responded_at', new Date()).set('accepted_at', null); }
  revoke() { return this.set('status', 'revoked').set('revoked_at', new Date()).set('active', false); }
}

function idOf(value) { return value?.get?.('_id') ?? value?._id ?? value?.id ?? value; }

Model.register(KanbanBoardMember);
export default KanbanBoardMember;

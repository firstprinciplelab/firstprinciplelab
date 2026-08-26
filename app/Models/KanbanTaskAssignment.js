// app/Models/KanbanTaskAssignment.js
'use strict';

import { Model, ObjectId } from '#rawmongo';
import KanbanTask from './KanbanTask.js';
import KanbanBoard from './KanbanBoard.js';

const ROLES = ['assignee', 'collaborator', 'watcher'];
const STATUSES = ['pending', 'accepted', 'declined', 'revoked'];

const KanbanTaskAssignmentSchema = Object.freeze({
  task_id: { type: ObjectId, ref: KanbanTask, required: true },
  board_id: { type: ObjectId, ref: KanbanBoard, required: true },
  user_id: { type: String, required: true, trim: true },
  role: { type: String, enum: ROLES, default: 'assignee' },
  status: { type: String, enum: STATUSES, default: 'pending' },
  permissions: { type: Object, default: () => ({}) },
  assigned_by: { type: String, default: '' },
  invited_by: { type: String, default: '' },
  invited_at: { type: Date, default: () => new Date() },
  responded_at: { type: Date, default: null },
  accepted_at: { type: Date, default: null },
  revoked_at: { type: Date, default: null },
  active: { type: Boolean, default: true },
  metadata: { type: Object, default: () => ({}) },
});

export class KanbanTaskAssignment extends Model {
  static schema = KanbanTaskAssignmentSchema;
  static timestamps = true;
  static strict = true;
  static get collectionName() { return 'kanban_task_assignments'; }

  static active() { return this.query().where('active', true); }
  static accepted() { return this.active().where('status', 'accepted'); }
  static pending() { return this.active().where('status', 'pending'); }
  static forTask(taskOrId) { return this.active().where('task_id', idOf(taskOrId)); }
  static forUser(userId) { return this.active().where('user_id', String(userId || '')); }

  static async assignment(taskOrId, userId, { includePending = true } = {}) {
    let query = this.forTask(taskOrId).where('user_id', String(userId || ''));
    if (!includePending) query = query.where('status', 'accepted');
    return query.first();
  }

  accept() {
    const now = new Date();
    return this.set('status', 'accepted').set('responded_at', now).set('accepted_at', now).set('revoked_at', null).set('active', true);
  }

  decline() { return this.set('status', 'declined').set('responded_at', new Date()).set('accepted_at', null); }
  revoke() { return this.set('status', 'revoked').set('revoked_at', new Date()).set('active', false); }
}

function idOf(value) { return value?.get?.('_id') ?? value?._id ?? value?.id ?? value; }

Model.register(KanbanTaskAssignment);
export default KanbanTaskAssignment;

// app/Models/KanbanNotification.js
'use strict';

import { Model, ObjectId } from '#rawmongo';

const Schema = Object.freeze({
  user_id: { type: String, required: true, trim: true },
  board_id: { type: ObjectId, default: null },
  task_id: { type: ObjectId, default: null },
  type: { type: String, required: true, trim: true, maxlength: 120 },
  title: { type: String, required: true, trim: true, maxlength: 220 },
  body: { type: String, default: '', trim: true, maxlength: 1500 },
  action_url: { type: String, default: '', trim: true, maxlength: 1000 },
  dedupe_key: { type: String, default: null, trim: true, maxlength: 300 },
  payload: { type: Object, default: () => ({}) },
  read_at: { type: Date, default: null },
  expires_at: { type: Date, default: null },
  metadata: { type: Object, default: () => ({}) },
});

export class KanbanNotification extends Model {
  static schema = Schema;
  static timestamps = true;
  static strict = true;
  static get collectionName() { return 'kanban_notifications'; }
  static forUser(userId) { return this.query().where('user_id', String(userId || '')).latest('createdAt'); }
  static unreadFor(userId) { return this.forUser(userId).where('read_at', null); }
  markRead() { return this.set('read_at', new Date()); }
}

Model.register(KanbanNotification);
export default KanbanNotification;

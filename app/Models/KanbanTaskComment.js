// app/Models/KanbanTaskComment.js
'use strict';

import { Model, ObjectId } from '#rawmongo';
import KanbanTask from './KanbanTask.js';
import KanbanBoard from './KanbanBoard.js';

const Schema = Object.freeze({
  task_id: { type: ObjectId, ref: KanbanTask, required: true },
  board_id: { type: ObjectId, ref: KanbanBoard, required: true },
  body: { type: String, required: true, trim: true, maxlength: 8000 },
  mentioned_user_ids: { type: Array, of: String, default: () => [] },
  version: { type: Number, default: 1 },
  created_by: { type: String, required: true, trim: true },
  updated_by: { type: String, default: '' },
  edited_at: { type: Date, default: null },
  deleted_by: { type: String, default: '' },
  deleted_at: { type: Date, default: null },
  active: { type: Boolean, default: true },
  metadata: { type: Object, default: () => ({}) },
});

export class KanbanTaskComment extends Model {
  static schema = Schema;
  static timestamps = true;
  static strict = true;
  static get collectionName() { return 'kanban_task_comments'; }
  static active() { return this.query().where('active', true).where('deleted_at', null).latest('createdAt'); }
  static forTask(taskOrId) { return this.active().where('task_id', idOf(taskOrId)); }
  archive(userId = '') { return this.set('active', false).set('deleted_by', String(userId || '')).set('deleted_at', new Date()); }
}
function idOf(value) { return value?.get?.('_id') ?? value?._id ?? value?.id ?? value; }
Model.register(KanbanTaskComment);
export default KanbanTaskComment;

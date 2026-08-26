// app/Models/KanbanTaskChecklistItem.js
'use strict';

import { Model, ObjectId } from '#rawmongo';
import KanbanTask from './KanbanTask.js';
import KanbanBoard from './KanbanBoard.js';

const Schema = Object.freeze({
  task_id: { type: ObjectId, ref: KanbanTask, required: true },
  board_id: { type: ObjectId, ref: KanbanBoard, required: true },
  title: { type: String, required: true, trim: true, maxlength: 300 },
  done: { type: Boolean, default: false },
  position: { type: Number, default: 0 },
  assigned_to: { type: String, default: '', trim: true },
  due_date: { type: Date, default: null },
  created_by: { type: String, default: '' },
  completed_by: { type: String, default: '' },
  completed_at: { type: Date, default: null },
  active: { type: Boolean, default: true },
});

export class KanbanTaskChecklistItem extends Model {
  static schema = Schema;
  static timestamps = true;
  static strict = true;
  static get collectionName() { return 'kanban_task_checklists'; }
  static active() { return this.query().where('active', true).orderBy('position', 'asc'); }
  static forTask(taskOrId) { return this.active().where('task_id', idOf(taskOrId)); }
  markDone(userId = '') { return this.set('done', true).set('completed_by', String(userId || '')).set('completed_at', new Date()); }
  markOpen() { return this.set('done', false).set('completed_by', '').set('completed_at', null); }
  archive() { return this.set('active', false); }
}
function idOf(value) { return value?.get?.('_id') ?? value?._id ?? value?.id ?? value; }
Model.register(KanbanTaskChecklistItem);
export default KanbanTaskChecklistItem;

// app/Models/KanbanTaskActivityLog.js
'use strict';

import { Model, ObjectId } from '#rawmongo';
import KanbanTask from './KanbanTask.js';
import KanbanBoard from './KanbanBoard.js';

const Schema = Object.freeze({
  task_id: { type: ObjectId, ref: KanbanTask, default: null },
  board_id: { type: ObjectId, ref: KanbanBoard, default: null },
  action: { type: String, required: true, trim: true, maxlength: 160 },
  actor_id: { type: String, required: true, trim: true },
  actor_name: { type: String, default: '', trim: true, maxlength: 180 },
  before: { type: Object, default: () => ({}) },
  after: { type: Object, default: () => ({}) },
  changes: { type: Object, default: () => ({}) },
  message: { type: String, default: '', trim: true, maxlength: 1500 },
  request_id: { type: String, default: '', trim: true, maxlength: 160 },
  ip: { type: String, default: '', maxlength: 96 },
  user_agent: { type: String, default: '', maxlength: 500 },
  metadata: { type: Object, default: () => ({}) },
});

export class KanbanTaskActivityLog extends Model {
  static schema = Schema;
  static timestamps = true;
  static strict = true;
  static get collectionName() { return 'kanban_task_activity_logs'; }
  static forTask(taskOrId) { return this.query().where('task_id', idOf(taskOrId)).latest('createdAt'); }
  static forBoard(boardOrId) { return this.query().where('board_id', idOf(boardOrId)).latest('createdAt'); }
}
function idOf(value) { return value?.get?.('_id') ?? value?._id ?? value?.id ?? value; }
Model.register(KanbanTaskActivityLog);
export default KanbanTaskActivityLog;

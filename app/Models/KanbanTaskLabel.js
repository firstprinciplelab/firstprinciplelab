// app/Models/KanbanTaskLabel.js
'use strict';

import { Model, ObjectId } from '#rawmongo';
import KanbanBoard from './KanbanBoard.js';

const Schema = Object.freeze({
  board_id: { type: ObjectId, ref: KanbanBoard, required: true },
  name: { type: String, required: true, trim: true, maxlength: 60 },
  color: { type: String, default: 'primary', trim: true, maxlength: 32 },
  description: { type: String, default: '', trim: true, maxlength: 500 },
  created_by: { type: String, default: '' },
  active: { type: Boolean, default: true },
});

export class KanbanTaskLabel extends Model {
  static schema = Schema;
  static timestamps = true;
  static strict = true;
  static get collectionName() { return 'kanban_task_labels'; }
  static active() { return this.query().where('active', true).orderBy('name', 'asc'); }
  static forBoard(boardOrId) { return this.active().where('board_id', idOf(boardOrId)); }
  archive() { return this.set('active', false); }
}
function idOf(value) { return value?.get?.('_id') ?? value?._id ?? value?.id ?? value; }
Model.register(KanbanTaskLabel);
export default KanbanTaskLabel;

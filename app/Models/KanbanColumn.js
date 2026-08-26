// app/Models/KanbanColumn.js
'use strict';

import { Model, ObjectId } from '#rawmongo';
import KanbanBoard from './KanbanBoard.js';

const KanbanColumnSchema = Object.freeze({
  board_id: { type: ObjectId, ref: KanbanBoard, required: true },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  key: { type: String, required: true, trim: true, lowercase: true, maxlength: 140 },
  color: { type: String, default: 'secondary', trim: true, maxlength: 32 },
  position: { type: Number, default: 0 },
  wip_limit: { type: Number, default: 0, min: 0 },
  is_done: { type: Boolean, default: false },
  version: { type: Number, default: 1 },
  active: { type: Boolean, default: true },
  archived_at: { type: Date, default: null },
  archived_by: { type: String, default: '' },
  created_by: { type: String, default: '' },
  updated_by: { type: String, default: '' },
  metadata: { type: Object, default: () => ({}) },
});

export class KanbanColumn extends Model {
  static schema = KanbanColumnSchema;
  static timestamps = true;
  static strict = true;
  static get collectionName() { return 'kanban_columns'; }

  static active() {
    return this.query().where('active', true).where('archived_at', null).orderBy('position', 'asc');
  }

  static forBoard(boardOrId) {
    return this.active().where('board_id', idOf(boardOrId));
  }

  board() { return this.belongsTo(KanbanBoard, 'board_id'); }

  tasks() {
    const Task = Model.resolve('KanbanTask');
    if (!Task) throw new Error('KanbanTask model is not registered.');
    return this.hasMany(Task, 'column_id');
  }

  bumpVersion() { return this.set('version', Number(this.get('version') || 0) + 1); }

  archive(userId = '') {
    return this
      .set('active', false)
      .set('archived_at', new Date())
      .set('archived_by', String(userId || ''))
      .bumpVersion();
  }

  static slugify(value) {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'column';
  }
}

function idOf(value) { return value?.get?.('_id') ?? value?._id ?? value?.id ?? value; }

KanbanColumn.pre('validate', function () {
  if (!this.get('key') && this.get('title')) this.set('key', KanbanColumn.slugify(this.get('title')));
});

Model.register(KanbanColumn);
export default KanbanColumn;

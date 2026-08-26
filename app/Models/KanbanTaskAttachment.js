// app/Models/KanbanTaskAttachment.js
'use strict';

import { Model, ObjectId } from '#rawmongo';
import KanbanTask from './KanbanTask.js';
import KanbanBoard from './KanbanBoard.js';

const Schema = Object.freeze({
  task_id: { type: ObjectId, ref: KanbanTask, required: true },
  board_id: { type: ObjectId, ref: KanbanBoard, required: true },
  disk: { type: String, default: 'private', trim: true },
  path: { type: String, required: true, trim: true },
  url: { type: String, default: '', trim: true },
  original_name: { type: String, required: true, trim: true, maxlength: 255 },
  stored_name: { type: String, required: true, trim: true, maxlength: 255 },
  size: { type: Number, default: 0 },
  mime_type: { type: String, default: 'application/octet-stream', trim: true },
  sha256: { type: String, default: '', trim: true, maxlength: 128 },
  kind: { type: String, enum: ['image', 'document', 'spreadsheet', 'file'], default: 'file' },
  uploaded_by: { type: String, required: true, trim: true },
  deleted_by: { type: String, default: '' },
  deleted_at: { type: Date, default: null },
  active: { type: Boolean, default: true },
  metadata: { type: Object, default: () => ({}) },
});

export class KanbanTaskAttachment extends Model {
  static schema = Schema;
  static timestamps = true;
  static strict = true;
  static get collectionName() { return 'kanban_task_attachments'; }
  static active() { return this.query().where('active', true).where('deleted_at', null).latest('createdAt'); }
  static forTask(taskOrId) { return this.active().where('task_id', idOf(taskOrId)); }
  archive(userId = '') { return this.set('active', false).set('deleted_by', String(userId || '')).set('deleted_at', new Date()); }
}
function idOf(value) { return value?.get?.('_id') ?? value?._id ?? value?.id ?? value; }
Model.register(KanbanTaskAttachment);
export default KanbanTaskAttachment;

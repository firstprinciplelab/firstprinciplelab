// app/Models/KanbanTask.js
'use strict';

import { Model, ObjectId } from '#rawmongo';
import KanbanBoard from './KanbanBoard.js';
import KanbanColumn from './KanbanColumn.js';

const STATUSES = ['todo', 'in_progress', 'review', 'blocked', 'done', 'archived'];
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const VISIBILITIES = ['private', 'participants', 'board', 'public'];

const KanbanTaskSchema = Object.freeze({
  board_id: { type: ObjectId, ref: KanbanBoard, required: true },
  column_id: { type: ObjectId, ref: KanbanColumn, required: true },
  legacy_board_id: { type: ObjectId, default: null },
  title: { type: String, required: true, trim: true, minlength: 1, maxlength: 220 },
  slug: { type: String, default: '', trim: true, lowercase: true, maxlength: 260 },
  description: { type: String, trim: true, default: '', maxlength: 20_000 },
  owner_id: { type: String, required: true, trim: true },
  visibility: { type: String, enum: VISIBILITIES, default: 'board' },
  position: { type: Number, default: 0 },
  status: { type: String, enum: STATUSES, default: 'todo' },
  priority: { type: String, enum: PRIORITIES, default: 'normal' },
  start_date: { type: Date, default: null },
  due_date: { type: Date, default: null },
  completed_at: { type: Date, default: null },
  completed_by: { type: String, default: '' },
  label_ids: { type: Array, of: String, default: () => [] },
  assignee_ids: { type: Array, of: String, default: () => [] },
  participant_ids: { type: Array, of: String, default: () => [] },
  watcher_ids: { type: Array, of: String, default: () => [] },
  // Backward compatibility with the existing UI/API.
  assigned_to: { type: Array, of: String, default: () => [] },
  attachment_count: { type: Number, default: 0 },
  comment_count: { type: Number, default: 0 },
  checklist_total: { type: Number, default: 0 },
  checklist_done: { type: Number, default: 0 },
  version: { type: Number, default: 1 },
  client_request_id: { type: String, default: null, trim: true },
  public_slug: { type: String, default: null, trim: true, lowercase: true },
  published_at: { type: Date, default: null },
  active: { type: Boolean, default: true },
  archived_at: { type: Date, default: null },
  archived_by: { type: String, default: '' },
  created_by: { type: String, default: '' },
  updated_by: { type: String, default: '' },
  metadata: { type: Object, default: () => ({}) },
});

export class KanbanTask extends Model {
  static schema = KanbanTaskSchema;
  static timestamps = true;
  static strict = true;
  static get collectionName() { return 'kanban_tasks'; }

  static active() {
    return this.query().where('active', true).where('archived_at', null).orderBy('position', 'asc');
  }

  static forBoard(boardOrId) { return this.active().where('board_id', idOf(boardOrId)); }
  static forColumn(columnOrId) { return this.active().where('column_id', idOf(columnOrId)); }
  static ownedBy(userId) { return this.active().where('owner_id', String(userId || '')); }
  static assignedTo(userId) { return this.active().whereIn('assignee_ids', [String(userId || '')]); }
  static dueBefore(date) { return this.active().where('due_date', '<=', date); }

  board() { return this.belongsTo(KanbanBoard, 'board_id'); }
  column() { return this.belongsTo(KanbanColumn, 'column_id'); }
  comments() { return this.hasMany(Model.resolve('KanbanTaskComment'), 'task_id'); }
  attachments() { return this.hasMany(Model.resolve('KanbanTaskAttachment'), 'task_id'); }
  checklist() { return this.hasMany(Model.resolve('KanbanTaskChecklistItem'), 'task_id'); }
  activity() { return this.hasMany(Model.resolve('KanbanTaskActivityLog'), 'task_id'); }
  assignments() { return this.hasMany(Model.resolve('KanbanTaskAssignment'), 'task_id'); }

  bumpVersion() { return this.set('version', Number(this.get('version') || 0) + 1); }

  complete(userId = '') {
    return this
      .set('status', 'done')
      .set('completed_at', new Date())
      .set('completed_by', String(userId || ''))
      .bumpVersion();
  }

  reopen() {
    return this
      .set('status', 'todo')
      .set('completed_at', null)
      .set('completed_by', '')
      .bumpVersion();
  }

  archive(userId = '') {
    return this
      .set('active', false)
      .set('status', 'archived')
      .set('archived_at', new Date())
      .set('archived_by', String(userId || ''))
      .bumpVersion();
  }

  static slugify(value) {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'task';
  }
}

function idOf(value) { return value?.get?.('_id') ?? value?._id ?? value?.id ?? value; }
function uniqueStrings(value) {
  return [...new Set((Array.isArray(value) ? value : []).map((item) => String(item || '').trim()).filter(Boolean))];
}

KanbanTask.pre('validate', function () {
  if (!this.get('slug') && this.get('title')) this.set('slug', KanbanTask.slugify(this.get('title')));
  const assignees = uniqueStrings(this.get('assignee_ids')?.length ? this.get('assignee_ids') : this.get('assigned_to'));
  const participants = uniqueStrings([...(this.get('participant_ids') || []), ...assignees]);
  this.set('assignee_ids', assignees);
  this.set('assigned_to', assignees);
  this.set('participant_ids', participants);
  this.set('watcher_ids', uniqueStrings(this.get('watcher_ids')));
  this.set('label_ids', uniqueStrings(this.get('label_ids')));
  if (!this.get('created_by') && this.get('owner_id')) this.set('created_by', this.get('owner_id'));
});

Model.register(KanbanTask);
export default KanbanTask;

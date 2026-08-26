// app/Models/KanbanBoard.js
'use strict';

import { Model } from '#rawmongo';

const VISIBILITIES = ['private', 'shared', 'staff', 'public', 'admin'];
const KINDS = ['personal', 'team', 'project', 'public'];
const TASK_VISIBILITIES = ['private', 'participants', 'board', 'public'];

const KanbanBoardSchema = Object.freeze({
  title: { type: String, required: true, trim: true, minlength: 1, maxlength: 140 },
  slug: { type: String, required: true, trim: true, lowercase: true, maxlength: 180 },
  description: { type: String, trim: true, default: '', maxlength: 4000 },
  owner_id: { type: String, required: true, trim: true },
  system_key: { type: String, default: null, trim: true },
  kind: { type: String, enum: KINDS, default: 'project' },
  visibility: { type: String, enum: VISIBILITIES, default: 'private' },
  default_task_visibility: { type: String, enum: TASK_VISIBILITIES, default: 'board' },
  color: { type: String, default: 'primary', trim: true, maxlength: 32 },
  icon: { type: String, default: 'tabler-layout-kanban', trim: true, maxlength: 80 },
  version: { type: Number, default: 1 },
  client_request_id: { type: String, default: null, trim: true, maxlength: 200 },
  settings: { type: Object, default: () => ({}) },
  metadata: { type: Object, default: () => ({}) },
  active: { type: Boolean, default: true },
  archived_at: { type: Date, default: null },
  archived_by: { type: String, default: '' },
  created_by: { type: String, default: '' },
  updated_by: { type: String, default: '' },
});

export class KanbanBoard extends Model {
  static schema = KanbanBoardSchema;
  static timestamps = true;
  static strict = true;

  // We intentionally use a new collection because the previous kanban_boards
  // collection represented columns rather than true boards/workspaces.
  static get collectionName() { return 'kanban_workspaces'; }

  static active() {
    return this.query().where('active', true).where('archived_at', null).latest('updatedAt');
  }

  static ownedBy(userId) {
    return this.active().where('owner_id', String(userId || ''));
  }

  static systemFor(userId, systemKey) {
    return this.query()
      .where('owner_id', String(userId || ''))
      .where('system_key', String(systemKey || ''))
      .first();
  }

  static bySlug(slug) {
    return this.query().where('slug', this.slugify(slug)).where('active', true).first();
  }

  columns() {
    const Column = Model.resolve('KanbanColumn');
    if (!Column) throw new Error('KanbanColumn model is not registered.');
    return this.hasMany(Column, 'board_id');
  }

  members() {
    const Member = Model.resolve('KanbanBoardMember');
    if (!Member) throw new Error('KanbanBoardMember model is not registered.');
    return this.hasMany(Member, 'board_id');
  }

  tasks() {
    const Task = Model.resolve('KanbanTask');
    if (!Task) throw new Error('KanbanTask model is not registered.');
    return this.hasMany(Task, 'board_id');
  }

  bumpVersion() {
    return this.set('version', Number(this.get('version') || 0) + 1);
  }

  archive(userId = '') {
    return this
      .set('active', false)
      .set('archived_at', new Date())
      .set('archived_by', String(userId || ''))
      .bumpVersion();
  }

  restore() {
    return this
      .set('active', true)
      .set('archived_at', null)
      .set('archived_by', '')
      .bumpVersion();
  }

  static slugify(value) {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'board';
  }
}

KanbanBoard.pre('validate', function () {
  if (!this.get('slug') && this.get('title')) this.set('slug', KanbanBoard.slugify(this.get('title')));
  if (!this.get('created_by') && this.get('owner_id')) this.set('created_by', this.get('owner_id'));
  if (!this.get('updated_by') && this.get('owner_id')) this.set('updated_by', this.get('owner_id'));
});

Model.register(KanbanBoard);
export default KanbanBoard;

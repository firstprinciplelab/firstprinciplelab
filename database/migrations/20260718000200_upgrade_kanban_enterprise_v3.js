// database/migrations/20260718000200_upgrade_kanban_enterprise_v3.js
'use strict';

import { Schema } from '#rawmongo';

const COLLECTIONS = [
  'kanban_workspaces',
  'kanban_columns',
  'kanban_workspace_members',
  'kanban_tasks',
  'kanban_task_assignments',
  'kanban_task_comments',
  'kanban_task_attachments',
  'kanban_task_activity_logs',
  'kanban_task_checklists',
  'kanban_task_labels',
  'kanban_notifications',
];

async function ensureCollection(name) {
  if (typeof Schema.ensureCollection === 'function') return Schema.ensureCollection(name);
  try { return await Schema.create(name, () => {}); }
  catch (error) {
    if (/already exists|namespace exists|NamespaceExists/i.test(String(error?.message || error))) return null;
    throw error;
  }
}

export default class UpgradeKanbanEnterpriseV3 {
  async up() {
    for (const name of COLLECTIONS) await ensureCollection(name);

    await Schema.table('kanban_workspaces', (collection) => {
      collection.index(
        { owner_id: 1, system_key: 1 },
        {
          unique: true,
          name: 'kanban_workspaces_owner_system_unique',
          partialFilterExpression: { system_key: { $type: 'string' }, active: true },
        },
      );
      collection.index({ slug: 1 }, { unique: true, name: 'kanban_workspaces_slug_unique' });
      collection.index({ owner_id: 1, active: 1, archived_at: 1, updatedAt: -1 }, { name: 'kanban_workspaces_owner_active' });
      collection.index({ visibility: 1, active: 1, updatedAt: -1 }, { name: 'kanban_workspaces_visibility_active' });
      collection.index({ kind: 1, active: 1, updatedAt: -1 }, { name: 'kanban_workspaces_kind_active' });
      collection.index({ client_request_id: 1 }, { unique: true, sparse: true, name: 'kanban_workspaces_client_request_unique' });
      collection.index({ updatedAt: -1, version: 1 }, { name: 'kanban_workspaces_updated_version' });
    }, { failFast: true });

    await Schema.table('kanban_columns', (collection) => {
      collection.index({ board_id: 1, key: 1 }, { unique: true, name: 'kanban_columns_board_key_unique' });
      collection.index({ board_id: 1, active: 1, position: 1 }, { name: 'kanban_columns_board_position' });
      collection.index({ board_id: 1, is_done: 1, active: 1 }, { name: 'kanban_columns_board_done' });
    }, { failFast: true });

    await Schema.table('kanban_workspace_members', (collection) => {
      collection.index({ board_id: 1, user_id: 1 }, { unique: true, name: 'kanban_workspace_members_board_user_unique' });
      collection.index({ user_id: 1, status: 1, active: 1, updatedAt: -1 }, { name: 'kanban_workspace_members_user_status' });
      collection.index({ board_id: 1, status: 1, role: 1, active: 1 }, { name: 'kanban_workspace_members_board_role' });
      collection.index({ invited_at: -1, status: 1 }, { name: 'kanban_workspace_members_invited' });
    }, { failFast: true });

    await Schema.table('kanban_tasks', (collection) => {
      collection.index({ board_id: 1, column_id: 1, active: 1, position: 1 }, { name: 'kanban_tasks_board_column_position' });
      collection.index({ board_id: 1, status: 1, priority: 1, due_date: 1 }, { name: 'kanban_tasks_board_status_priority_due' });
      collection.index({ owner_id: 1, active: 1, status: 1, updatedAt: -1 }, { name: 'kanban_tasks_owner_status' });
      collection.index({ assignee_ids: 1, active: 1, status: 1, due_date: 1 }, { name: 'kanban_tasks_assignees_due' });
      collection.index({ participant_ids: 1, active: 1, updatedAt: -1 }, { name: 'kanban_tasks_participants_updated' });
      collection.index({ watcher_ids: 1, active: 1, updatedAt: -1 }, { name: 'kanban_tasks_watchers_updated' });
      collection.index({ visibility: 1, active: 1, published_at: -1 }, { name: 'kanban_tasks_visibility_published' });
      collection.index({ due_date: 1, active: 1, status: 1 }, { name: 'kanban_tasks_due_status' });
      collection.index({ client_request_id: 1 }, { unique: true, sparse: true, name: 'kanban_tasks_client_request_unique' });
      collection.index({ public_slug: 1 }, { unique: true, sparse: true, name: 'kanban_tasks_public_slug_unique' });
      collection.index({ board_id: 1, version: 1, updatedAt: -1 }, { name: 'kanban_tasks_version_updated' });
      collection.index({ legacy_board_id: 1 }, { sparse: true, name: 'kanban_tasks_legacy_board' });
    }, { failFast: true });

    await Schema.table('kanban_task_assignments', (collection) => {
      collection.index({ task_id: 1, user_id: 1 }, { unique: true, name: 'kanban_task_assignments_task_user_unique' });
      collection.index({ user_id: 1, status: 1, active: 1, updatedAt: -1 }, { name: 'kanban_task_assignments_user_status' });
      collection.index({ board_id: 1, status: 1, role: 1, active: 1 }, { name: 'kanban_task_assignments_board_status' });
      collection.index({ task_id: 1, status: 1, role: 1, active: 1 }, { name: 'kanban_task_assignments_task_status' });
    }, { failFast: true });

    await Schema.table('kanban_task_comments', (collection) => {
      collection.index({ task_id: 1, active: 1, createdAt: -1 }, { name: 'kanban_comments_task_timeline' });
      collection.index({ board_id: 1, createdAt: -1 }, { name: 'kanban_comments_board_timeline' });
      collection.index({ mentioned_user_ids: 1, active: 1, createdAt: -1 }, { name: 'kanban_comments_mentions' });
      collection.index({ created_by: 1, createdAt: -1 }, { name: 'kanban_comments_author' });
    }, { failFast: true });

    await Schema.table('kanban_task_attachments', (collection) => {
      collection.index({ task_id: 1, active: 1, createdAt: -1 }, { name: 'kanban_attachments_task_timeline' });
      collection.index({ board_id: 1, active: 1, createdAt: -1 }, { name: 'kanban_attachments_board_timeline' });
      collection.index({ uploaded_by: 1, createdAt: -1 }, { name: 'kanban_attachments_uploader' });
      collection.index({ sha256: 1, task_id: 1 }, { sparse: true, name: 'kanban_attachments_checksum' });
    }, { failFast: true });

    await Schema.table('kanban_task_activity_logs', (collection) => {
      collection.index({ task_id: 1, createdAt: -1 }, { name: 'kanban_activity_task_timeline' });
      collection.index({ board_id: 1, createdAt: -1 }, { name: 'kanban_activity_board_timeline' });
      collection.index({ actor_id: 1, createdAt: -1 }, { name: 'kanban_activity_actor_timeline' });
      collection.index({ action: 1, createdAt: -1 }, { name: 'kanban_activity_action_timeline' });
      collection.index({ request_id: 1 }, { sparse: true, name: 'kanban_activity_request' });
    }, { failFast: true });

    await Schema.table('kanban_task_checklists', (collection) => {
      collection.index({ task_id: 1, active: 1, position: 1 }, { name: 'kanban_checklists_task_position' });
      collection.index({ assigned_to: 1, done: 1, due_date: 1 }, { sparse: true, name: 'kanban_checklists_assignee_due' });
      collection.index({ board_id: 1, done: 1, due_date: 1 }, { name: 'kanban_checklists_board_due' });
    }, { failFast: true });

    await Schema.table('kanban_task_labels', (collection) => {
      collection.index({ board_id: 1, name: 1 }, { unique: true, name: 'kanban_labels_board_name_unique' });
      collection.index({ board_id: 1, active: 1, name: 1 }, { name: 'kanban_labels_board_active' });
    }, { failFast: true });

    await Schema.table('kanban_notifications', (collection) => {
      collection.index({ user_id: 1, read_at: 1, createdAt: -1 }, { name: 'kanban_notifications_user_unread' });
      collection.index({ board_id: 1, user_id: 1, createdAt: -1 }, { name: 'kanban_notifications_board_user' });
      collection.index({ task_id: 1, user_id: 1, createdAt: -1 }, { name: 'kanban_notifications_task_user' });
      collection.index({ dedupe_key: 1 }, { unique: true, sparse: true, name: 'kanban_notifications_dedupe_unique' });
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'kanban_notifications_expiry' });
    }, { failFast: true });
  }

  async down() {
    // Non-destructive by design: application data is retained. Rollbacks can
    // remove these indexes explicitly after confirming no deployment uses v3.
  }
}

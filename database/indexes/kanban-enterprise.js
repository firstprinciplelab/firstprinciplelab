// database/indexes/kanban-enterprise.js
'use strict';

import { KanbanBoard } from '../../app/Models/KanbanBoard.js';
import { KanbanBoardMember } from '../../app/Models/KanbanBoardMember.js';
import { KanbanTask } from '../../app/Models/KanbanTask.js';
import { KanbanTaskAssignment } from '../../app/Models/KanbanTaskAssignment.js';
import { KanbanTaskComment } from '../../app/Models/KanbanTaskComment.js';
import { KanbanTaskAttachment } from '../../app/Models/KanbanTaskAttachment.js';
import { KanbanTaskActivityLog } from '../../app/Models/KanbanTaskActivityLog.js';
import { KanbanTaskChecklistItem } from '../../app/Models/KanbanTaskChecklistItem.js';
import { KanbanTaskLabel } from '../../app/Models/KanbanTaskLabel.js';
import { KanbanNotification } from '../../app/Models/KanbanNotification.js';

export async function syncKanbanEnterpriseIndexes() {
  await KanbanBoard.createIndexes([
    { key: { key: 1 }, name: 'kanban_boards_key_unique', unique: true, sparse: true },
    { key: { owner_id: 1, active: 1, order: 1 }, name: 'kanban_boards_owner_active_order_idx' },
    { key: { visibility: 1, active: 1, order: 1 }, name: 'kanban_boards_visibility_active_order_idx' },
  ]);

  await KanbanBoardMember.createIndexes([
    { key: { board_id: 1, user_id: 1 }, name: 'kanban_board_members_board_user_unique', unique: true, sparse: true },
    { key: { user_id: 1, active: 1 }, name: 'kanban_board_members_user_active_idx' },
    { key: { board_id: 1, active: 1, role: 1 }, name: 'kanban_board_members_board_active_role_idx' },
  ]);

  await KanbanTask.createIndexes([
    { key: { board_id: 1, active: 1, position: 1 }, name: 'kanban_tasks_board_active_position_idx' },
    { key: { board_id: 1, status: 1, active: 1, position: 1 }, name: 'kanban_tasks_board_status_idx' },
    { key: { assigned_to: 1, active: 1, due_date: 1 }, name: 'kanban_tasks_assignee_due_idx' },
    { key: { priority: 1, active: 1, due_date: 1 }, name: 'kanban_tasks_priority_due_idx' },
    { key: { created_by: 1, active: 1, createdAt: -1 }, name: 'kanban_tasks_creator_idx' },
  ]);

  await KanbanTaskAssignment.createIndexes([
    { key: { task_id: 1, user_id: 1 }, name: 'kanban_task_assignments_task_user_unique', unique: true, sparse: true },
    { key: { user_id: 1, active: 1, assigned_at: -1 }, name: 'kanban_task_assignments_user_active_idx' },
    { key: { board_id: 1, active: 1 }, name: 'kanban_task_assignments_board_idx' },
  ]);

  await KanbanTaskComment.createIndexes([
    { key: { task_id: 1, active: 1, createdAt: -1 }, name: 'kanban_task_comments_task_active_created_idx' },
    { key: { mentioned_user_ids: 1, createdAt: -1 }, name: 'kanban_task_comments_mentions_idx' },
  ]);

  await KanbanTaskAttachment.createIndexes([
    { key: { task_id: 1, active: 1, createdAt: -1 }, name: 'kanban_task_attachments_task_active_created_idx' },
    { key: { board_id: 1, active: 1 }, name: 'kanban_task_attachments_board_idx' },
    { key: { uploaded_by: 1, createdAt: -1 }, name: 'kanban_task_attachments_uploader_idx' },
  ]);

  await KanbanTaskActivityLog.createIndexes([
    { key: { task_id: 1, createdAt: -1 }, name: 'kanban_activity_task_created_idx' },
    { key: { board_id: 1, createdAt: -1 }, name: 'kanban_activity_board_created_idx' },
    { key: { actor_id: 1, createdAt: -1 }, name: 'kanban_activity_actor_idx' },
    { key: { action: 1, createdAt: -1 }, name: 'kanban_activity_action_idx' },
  ]);

  await KanbanTaskChecklistItem.createIndexes([
    { key: { task_id: 1, active: 1, position: 1 }, name: 'kanban_checklist_task_position_idx' },
    { key: { board_id: 1, active: 1 }, name: 'kanban_checklist_board_idx' },
  ]);

  await KanbanTaskLabel.createIndexes([
    { key: { board_id: 1, name: 1 }, name: 'kanban_labels_board_name_unique', unique: true, sparse: true },
    { key: { board_id: 1, active: 1, name: 1 }, name: 'kanban_labels_board_active_name_idx' },
  ]);

  await KanbanNotification.createIndexes([
    { key: { user_id: 1, read_at: 1, createdAt: -1 }, name: 'kanban_notifications_user_read_idx' },
    { key: { board_id: 1, createdAt: -1 }, name: 'kanban_notifications_board_idx' },
    { key: { task_id: 1, createdAt: -1 }, name: 'kanban_notifications_task_idx' },
  ]);
}

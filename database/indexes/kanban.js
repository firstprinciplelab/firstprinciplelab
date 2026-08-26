// database/indexes/kanban.js

import { KanbanBoard } from '../../app/Models/KanbanBoard.js';
import { KanbanTask } from '../../app/Models/KanbanTask.js';

export async function syncKanbanIndexes() {
  await KanbanBoard.createIndexes([
    { key: { key: 1 }, name: 'kanban_boards_key_unique', unique: true, sparse: true },
    { key: { active: 1, order: 1 }, name: 'kanban_boards_active_order_idx' },
  ]);

  await KanbanTask.createIndexes([
    { key: { board_id: 1, active: 1, position: 1 }, name: 'kanban_tasks_board_active_position_idx' },
    { key: { active: 1, due_date: 1 }, name: 'kanban_tasks_active_due_date_idx' },
    { key: { label: 1, priority: 1 }, name: 'kanban_tasks_label_priority_idx' },
  ]);
}
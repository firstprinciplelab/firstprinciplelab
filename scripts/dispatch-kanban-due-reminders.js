// scripts/dispatch-kanban-due-reminders.js
'use strict';

import { Application } from '../src/foundation/Application.js';
import KanbanTask from '../app/Models/KanbanTask.js';
import KanbanBoard from '../app/Models/KanbanBoard.js';
import KanbanService from '../app/Services/Kanban/KanbanService.js';
import { idOf, value, findById } from '../app/Services/Kanban/KanbanSupport.js';

const app = new Application(process.cwd());
await app.boot();
await app.mongo?.().ready?.();

const service = (() => {
  try { return app.resolve('kanban.service'); }
  catch {
    return new KanbanService({
      access: app.resolve?.('access'),
      events: app.resolve?.('events'),
      ws: app.resolve?.('ws'),
      storage: app.resolve?.('storage'),
      cache: app.resolve?.('cache'),
      logger: app.resolve?.('logger') || console,
    });
  }
})();

const now = new Date();
const horizonMinutes = Math.max(15, Math.min(7 * 24 * 60, Number(process.env.KANBAN_REMINDER_HORIZON_MINUTES || 24 * 60)));
const horizon = new Date(now.getTime() + horizonMinutes * 60_000);
const limit = Math.max(10, Math.min(1000, Number(process.env.KANBAN_REMINDER_BATCH || 200)));
const stats = { scanned: 0, notified: 0, skipped: 0 };

try {
  let tasks = await KanbanTask.active().where('due_date', '<=', horizon).take(limit).get();
  tasks = tasks.filter((task) => !['done', 'archived'].includes(String(value(task, 'status', 'todo'))) && value(task, 'due_date', null));
  stats.scanned = tasks.length;

  for (const task of tasks) {
    const board = await findById(KanbanBoard, value(task, 'board_id', ''));
    if (!board) { stats.skipped++; continue; }
    const due = new Date(value(task, 'due_date'));
    const overdue = due < now;
    const recipients = [...new Set([
      String(value(task, 'owner_id', '')),
      ...(Array.isArray(value(task, 'participant_ids', [])) ? value(task, 'participant_ids', []).map(String) : []),
      ...(Array.isArray(value(task, 'watcher_ids', [])) ? value(task, 'watcher_ids', []).map(String) : []),
    ].filter(Boolean))];

    const bucket = `${due.toISOString().slice(0, 13)}:${overdue ? 'overdue' : 'upcoming'}`;
    for (const userId of recipients) {
      const notification = await service.notifications.create({
        userId,
        board,
        task,
        type: overdue ? 'task.overdue' : 'task.due_soon',
        title: overdue ? `Overdue: ${value(task, 'title', 'Task')}` : `Due soon: ${value(task, 'title', 'Task')}`,
        body: `${value(board, 'title', 'Board')} · ${due.toLocaleString()}`,
        actionUrl: `/app-kanban?board=${encodeURIComponent(idOf(board))}&task=${encodeURIComponent(idOf(task))}`,
        dedupeKey: `kanban-due:${idOf(task)}:${userId}:${bucket}`,
        payload: { due_date: due.toISOString(), overdue },
        expiresAt: new Date(due.getTime() + 30 * 24 * 3600_000),
      });
      if (notification) stats.notified++;
    }
  }

  console.log(JSON.stringify({ ok: true, horizon: horizon.toISOString(), ...stats }, null, 2));
} finally {
  await app.shutdown?.();
}

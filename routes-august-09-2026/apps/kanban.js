"use strict";

import { Router } from "#Router";

 // Kanban Enterprise v3 route block
import KanbanController from '#controllers/Admin/KanbanController.js';


// Access middleware aliases are installed by src/foundation/providers/AccessServiceProvider.js.
// `staff` is the employee/cashier/server role in the current User model.
const CUSTOMER_AREA = 'role:customer|admin|super-admin';
const EMPLOYEE_AREA = 'role:staff|admin|super-admin';
const ADMIN_AREA = 'role:admin|super-admin';
const SUPER_ADMIN_AREA = 'role:super-admin';



// Public board publishing. Keep the data route before the slug page route.
Router.get('/boards/public/:slug/data', [KanbanController, 'publicBoardJson'])
  .name('kanban.public.data');

Router.get('/boards/public/:slug', [KanbanController, 'publicBoardPage'])
  .name('kanban.public.show');

// Authenticated application page and bootstrap endpoints.
Router.get('/app-kanban', [KanbanController, 'index'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('app.kanban');

Router.get('/admin/kanban/bootstrap', [KanbanController, 'bootstrap'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.bootstrap');

Router.get('/admin/kanban/users', [KanbanController, 'users'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.users');

Router.get('/admin/kanban/realtime-ticket', [KanbanController, 'realtimeTicket'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.realtime.ticket');

Router.get('/admin/kanban/notifications', [KanbanController, 'notifications'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.notifications');

Router.patch('/admin/kanban/notifications/:id/read', [KanbanController, 'markNotificationRead'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.notifications.read');

// Board invitation and member management routes must precede /boards/:id.
Router.post('/admin/kanban/boards/:id/respond', [KanbanController, 'respondBoardInvitation'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.boards.respond');

Router.get('/admin/kanban/boards/:id/members', [KanbanController, 'members'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.boards.members');

Router.post('/admin/kanban/boards/:id/members', [KanbanController, 'inviteMember'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.boards.members.store');

Router.patch('/admin/kanban/boards/:id/members/:userId', [KanbanController, 'updateMember'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.boards.members.update');

Router.delete('/admin/kanban/boards/:id/members/:userId', [KanbanController, 'removeMember'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.boards.members.destroy');

// Workflow columns.
Router.post('/admin/kanban/boards/:id/columns', [KanbanController, 'storeColumn'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.columns.store');

Router.patch('/admin/kanban/columns/:columnId', [KanbanController, 'updateColumn'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.columns.update');

Router.delete('/admin/kanban/columns/:columnId', [KanbanController, 'destroyColumn'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.columns.destroy');

// Board labels.
Router.post('/admin/kanban/boards/:id/labels', [KanbanController, 'storeLabel'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.labels.store');

Router.patch('/admin/kanban/labels/:labelId', [KanbanController, 'updateLabel'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.labels.update');

Router.delete('/admin/kanban/labels/:labelId', [KanbanController, 'destroyLabel'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.labels.destroy');

// Task subresources. Keep these before /tasks/:id.
Router.post('/admin/kanban/tasks/:id/respond', [KanbanController, 'respondTaskInvitation'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.tasks.respond');

Router.post('/admin/kanban/tasks/:id/comments', [KanbanController, 'addComment'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.tasks.comments.store');

Router.post('/admin/kanban/tasks/:id/checklist', [KanbanController, 'addChecklistItem'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.tasks.checklist.store');

Router.patch('/admin/kanban/tasks/:id/checklist/:itemId/toggle', [KanbanController, 'toggleChecklistItem'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.tasks.checklist.toggle');

Router.post('/admin/kanban/tasks/:id/attachments', [KanbanController, 'uploadAttachments'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.tasks.attachments.store');

Router.get('/admin/kanban/attachments/:id/download', [KanbanController, 'downloadAttachment'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.attachments.download');

Router.delete('/admin/kanban/attachments/:id', [KanbanController, 'deleteAttachment'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.attachments.destroy');

Router.post('/admin/kanban/reorder', [KanbanController, 'reorder'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.reorder');

// Main board/task CRUD.
Router.post('/admin/kanban/boards', [KanbanController, 'storeBoard'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.boards.store');

Router.get('/admin/kanban/boards/:id', [KanbanController, 'showBoard'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.boards.show');

Router.patch('/admin/kanban/boards/:id', [KanbanController, 'updateBoard'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.boards.update');

Router.delete('/admin/kanban/boards/:id', [KanbanController, 'destroyBoard'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.boards.destroy');

Router.post('/admin/kanban/tasks', [KanbanController, 'storeTask'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.tasks.store');

Router.get('/admin/kanban/tasks/:id', [KanbanController, 'showTask'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.tasks.show');

Router.patch('/admin/kanban/tasks/:id', [KanbanController, 'updateTask'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.tasks.update');

Router.delete('/admin/kanban/tasks/:id', [KanbanController, 'destroyTask'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.kanban.tasks.destroy');


export default Router;

// app/Services/Kanban/KanbanService.js
'use strict';

import { randomUUID } from 'node:crypto';

import KanbanBoard from '#models/KanbanBoard.js';
import KanbanColumn from '#models/KanbanColumn.js';
import KanbanBoardMember from '#models/KanbanBoardMember.js';
import KanbanTask from '#models/KanbanTask.js';
import KanbanTaskAssignment from '#models/KanbanTaskAssignment.js';
import KanbanTaskComment from '#models/KanbanTaskComment.js';
import KanbanTaskAttachment from '#models/KanbanTaskAttachment.js';
import KanbanTaskActivityLog from '#models/KanbanTaskActivityLog.js';
import KanbanTaskChecklistItem from '#models/KanbanTaskChecklistItem.js';
import KanbanTaskLabel from '#models/KanbanTaskLabel.js';
import KanbanNotification from '#models/KanbanNotification.js';
import { User } from '#models/User.js';

import KanbanAccessService from './KanbanAccessService.js';
import KanbanActivityService from './KanbanActivityService.js';
import KanbanRealtimeService from './KanbanRealtimeService.js';
import KanbanNotificationService from './KanbanNotificationService.js';
import KanbanUploadService from './KanbanUploadService.js';
import {
  value, idOf, objectId, userId, userRole, userDisplay, clean, lower, array, bool,
  number, dateOrNull, requestUser, requestApp, safeResolve, httpError, isAdmin,
  isStaff, findById, safePlain,
} from './KanbanSupport.js';

const BOARD_VISIBILITIES = ['private', 'shared', 'staff', 'public', 'admin'];
const BOARD_KINDS = ['personal', 'team', 'project', 'public'];
const TASK_VISIBILITIES = ['private', 'participants', 'board', 'public'];
const TASK_STATUSES = ['todo', 'in_progress', 'review', 'blocked', 'done', 'archived'];
const TASK_PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const MEMBER_ROLES = ['owner', 'manager', 'editor', 'member', 'viewer'];
const ASSIGNMENT_ROLES = ['assignee', 'collaborator', 'watcher'];
const INVITATION_RESPONSES = ['accepted', 'declined'];
const COLUMN_COLORS = ['primary', 'secondary', 'success', 'danger', 'warning', 'info', 'dark'];

const DEFAULT_COLUMNS = Object.freeze([
  { title: 'To Do', key: 'todo', color: 'secondary', position: 10, is_done: false },
  { title: 'In Progress', key: 'in-progress', color: 'primary', position: 20, is_done: false },
  { title: 'Review', key: 'review', color: 'warning', position: 30, is_done: false },
  { title: 'Done', key: 'done', color: 'success', position: 40, is_done: true },
]);

function normalizeChoice(input, allowed, fallback) {
  const normalized = lower(input).replace(/[\s-]+/g, '_');
  return allowed.includes(normalized) ? normalized : fallback;
}

function isDuplicateError(error) {
  return Number(error?.code) === 11000 || /duplicate|E11000|unique index/i.test(String(error?.message || error || ''));
}

function userSuffix(user) {
  return userId(user).replace(/[^a-zA-Z0-9]/g, '').slice(-8) || randomUUID().slice(0, 8);
}

function publicBoardUrl(board) {
  return `/boards/public/${encodeURIComponent(String(value(board, 'slug', '') || ''))}`;
}

function actionUrlForTask(task) {
  return `/app-kanban?board=${encodeURIComponent(idOf(value(task, 'board_id', '')))}&task=${encodeURIComponent(idOf(task))}`;
}

function maybePlain(valueToConvert) {
  if (!valueToConvert) return {};
  if (typeof valueToConvert.toJSON === 'function') return valueToConvert.toJSON();
  if (typeof valueToConvert.toObject === 'function') return valueToConvert.toObject();
  return typeof valueToConvert === 'object' ? { ...valueToConvert } : {};
}

function roleCanEdit(memberRole) {
  return ['owner', 'manager', 'editor'].includes(String(memberRole || '').toLowerCase());
}

function roleCanManage(memberRole) {
  return ['owner', 'manager'].includes(String(memberRole || '').toLowerCase());
}

async function mapLimit(items, limit, worker) {
  const queue = [...items];
  const runners = Array.from({ length: Math.max(1, Math.min(limit, queue.length || 1)) }, async () => {
    while (queue.length) {
      const current = queue.shift();
      await worker(current);
    }
  });
  await Promise.all(runners);
}

export class KanbanService {
  constructor({ access = null, events = null, ws = null, storage = null, cache = null, logger = console } = {}) {
    this.logger = logger || console;
    this.cache = cache;
    this.access = new KanbanAccessService({ access, logger: this.logger });
    this.activity = new KanbanActivityService({ logger: this.logger });
    this.realtime = new KanbanRealtimeService({ events, ws, logger: this.logger });
    this.notifications = new KanbanNotificationService({ realtime: this.realtime, logger: this.logger });
    this.uploads = new KanbanUploadService({ storage });
    this.taskPageSize = Math.max(20, Math.min(500, Number(process.env.KANBAN_TASK_PAGE_SIZE || 150)));
  }

  static fromRequest(req) {
    const app = requestApp(req);
    return new KanbanService({
      access: safeResolve(app, 'access'),
      events: safeResolve(app, 'events'),
      ws: safeResolve(app, 'ws') || safeResolve(app, 'websocket'),
      storage: safeResolve(app, 'storage'),
      cache: safeResolve(app, 'cache'),
      logger: safeResolve(app, 'logger', console),
    });
  }

  currentUser(req) {
    const user = requestUser(req);
    if (!user) throw httpError(401, 'Unauthenticated.', 'UNAUTHENTICATED');
    return user;
  }

  async ensureDefaultBoards(user, req = null) {
    const uid = userId(user);
    if (!uid) throw httpError(401, 'Unauthenticated.', 'UNAUTHENTICATED');
    const display = userDisplay(user);
    const suffix = userSuffix(user);
    const definitions = [
      {
        system_key: 'private',
        title: 'My Private Board',
        description: `A private workspace for ${display}; invited board members can collaborate on board-visible tasks.`,
        slug: `${KanbanBoard.slugify(display)}-${suffix}-private`,
        kind: 'personal',
        visibility: 'private',
        default_task_visibility: 'board',
        color: 'danger',
        icon: 'tabler-lock',
      },
      {
        system_key: 'public',
        title: 'My Public Board',
        description: `Public tasks and announcements published by ${display}.`,
        slug: `${KanbanBoard.slugify(display)}-${suffix}-public`,
        kind: 'public',
        visibility: 'public',
        default_task_visibility: 'public',
        color: 'success',
        icon: 'tabler-world',
      },
    ];

    const boards = [];
    for (const definition of definitions) {
      let board = await KanbanBoard.systemFor(uid, definition.system_key);
      if (!board) {
        try {
          board = await KanbanBoard.create({
            ...definition,
            owner_id: uid,
            active: true,
            created_by: uid,
            updated_by: uid,
            settings: { allow_member_task_create: true, allow_public_comments: false },
          });
          await this.activity.log({ req, actor: user, action: 'board.created', board, after: board, message: `${definition.title} created automatically.`, metadata: { automatic: true } });
        } catch (error) {
          board = await KanbanBoard.systemFor(uid, definition.system_key);
          if (!board) throw error;
        }
      }
      await this.ensureOwnerMembership(board, user);
      await this.ensureDefaultColumns(board, user);
      boards.push(board);
    }
    return boards;
  }

  async ensureOwnerMembership(board, user) {
    const uid = userId(user);
    let member = await KanbanBoardMember
      .query()
      .where('board_id', idOf(board))
      .where('user_id', uid)
      .first();
    if (!member) {
      try {
        member = await KanbanBoardMember.create({
          board_id: value(board, '_id'),
          user_id: uid,
          role: 'owner',
          status: 'accepted',
          invited_by: uid,
          invited_at: new Date(),
          responded_at: new Date(),
          accepted_at: new Date(),
          active: true,
        });
      } catch (error) {
        if (!isDuplicateError(error)) throw error;
        member = await KanbanBoardMember.query().where('board_id', idOf(board)).where('user_id', uid).first();
        if (!member) throw error;
        member.set('role', 'owner').accept();
        await member.save();
      }
    } else {
      member.set('role', 'owner').accept();
      await member.save();
    }
    this.access.invalidateBoard(idOf(board), uid);
    return member;
  }

  async ensureDefaultColumns(board, user) {
    const existing = await KanbanColumn.forBoard(board).get();
    if (existing.length) return existing;
    const uid = userId(user);
    const created = [];
    for (const definition of DEFAULT_COLUMNS) {
      try {
        created.push(await KanbanColumn.create({
          ...definition,
          board_id: value(board, '_id'),
          active: true,
          created_by: uid,
          updated_by: uid,
        }));
      } catch (error) {
        const found = await KanbanColumn.forBoard(board).where('key', definition.key).first();
        if (found) created.push(found); else throw error;
      }
    }
    return created;
  }

  async usersForAssignment(actor) {
    if (!actor || !isStaff(actor)) return [];
    const configuredRoles = String(process.env.KANBAN_ASSIGNABLE_ROLES || 'staff,manager,admin,super-admin')
      .split(',')
      .map((role) => role.trim().toLowerCase())
      .filter(Boolean);
    const rows = await User.query().whereIn('role', configuredRoles).where('status', 'active').get();
    return rows.map((user) => ({
      id: userId(user),
      name: userDisplay(user),
      email: value(user, 'email', ''),
      role: value(user, 'role', ''),
    }));
  }

  async userMap(ids = []) {
    const unique = [...new Set(ids.map(String).filter(Boolean))];
    if (!unique.length) return new Map();
    let users = [];
    try { users = await User.query().whereIn('_id', unique.map(objectId)).get(); }
    catch {
      for (const id of unique) {
        const user = await findById(User, id);
        if (user) users.push(user);
      }
    }
    return new Map(users.map((user) => [userId(user), { id: userId(user), name: userDisplay(user), email: value(user, 'email', ''), role: value(user, 'role', '') }]));
  }

  async boardPermissions(actor, board) {
    return {
      can_view: await this.access.canViewBoard(actor, board),
      can_edit: await this.access.canEditBoard(actor, board),
      can_manage: await this.access.canManageBoard(actor, board),
      can_create_task: await this.access.canCreateTask(actor, board),
      can_admin: isAdmin(actor),
    };
  }

  async boardDto(board, actor, { includeMembers = false, includeColumns = false } = {}) {
    const plain = maybePlain(board);
    const permissions = await this.boardPermissions(actor, board);
    const result = {
      ...plain,
      id: idOf(board),
      _id: idOf(board),
      title: value(board, 'title', ''),
      owner_id: String(value(board, 'owner_id', '')),
      visibility: value(board, 'visibility', 'private'),
      default_task_visibility: value(board, 'default_task_visibility', 'board'),
      public_url: value(board, 'visibility', '') === 'public' ? publicBoardUrl(board) : null,
      permissions,
    };
    if (includeColumns) result.columns = (await KanbanColumn.forBoard(board).get()).map((column) => this.columnDto(column));
    if (includeMembers) result.members = await this.memberDtos(board);
    return result;
  }

  columnDto(column) {
    const plain = maybePlain(column);
    return { ...plain, id: idOf(column), _id: idOf(column), board_id: idOf(value(column, 'board_id', '')) };
  }

  memberDto(member, users = new Map()) {
    const uid = String(value(member, 'user_id', ''));
    return {
      ...maybePlain(member),
      id: idOf(member),
      _id: idOf(member),
      board_id: idOf(value(member, 'board_id', '')),
      user_id: uid,
      user: users.get(uid) || { id: uid, name: uid },
    };
  }

  assignmentDto(assignment, users = new Map()) {
    const uid = String(value(assignment, 'user_id', ''));
    return {
      ...maybePlain(assignment),
      id: idOf(assignment),
      _id: idOf(assignment),
      task_id: idOf(value(assignment, 'task_id', '')),
      board_id: idOf(value(assignment, 'board_id', '')),
      user_id: uid,
      user: users.get(uid) || { id: uid, name: uid },
    };
  }

  async taskDto(task, actor, {
    detailed = false,
    board: suppliedBoard = null,
    assignments: suppliedAssignments = null,
    users: suppliedUsers = null,
    labels: suppliedLabels = null,
  } = {}) {
    const plain = maybePlain(task);
    const board = suppliedBoard || await findById(KanbanBoard, value(task, 'board_id', ''));
    const assignments = suppliedAssignments || await KanbanTaskAssignment.forTask(task).get();
    const userIds = assignments.map((assignment) => String(value(assignment, 'user_id', '')));
    const users = suppliedUsers || await this.userMap(userIds);
    const assignmentRows = assignments.map((assignment) => this.assignmentDto(assignment, users));
    const labels = suppliedLabels || await this.labelsForTask(task);
    const permissions = {
      can_view: await this.access.canViewTask(actor, task, board),
      can_edit: await this.access.canEditTask(actor, task, board),
      can_archive: await this.access.canArchiveTask(actor, task, board),
      can_assign: await this.access.canAssignTask(actor, task, board),
      can_comment: await this.access.canComment(actor, task, board),
      can_upload: await this.access.canUpload(actor, task, board),
    };
    const dto = {
      ...plain,
      id: idOf(task),
      _id: idOf(task),
      board_id: idOf(value(task, 'board_id', '')),
      column_id: idOf(value(task, 'column_id', '')),
      assigned_to: assignmentRows.filter((row) => row.role === 'assignee' && ['pending', 'accepted'].includes(row.status)).map((row) => row.user_id),
      assignee_names: assignmentRows.filter((row) => row.role === 'assignee' && ['pending', 'accepted'].includes(row.status)).map((row) => row.user?.name || row.user_id),
      assignments: assignmentRows,
      labels,
      permissions,
      public_url: value(task, 'visibility', '') === 'public' && board?.get?.('visibility') === 'public'
        ? `${publicBoardUrl(board)}?task=${encodeURIComponent(idOf(task))}`
        : null,
    };
    if (detailed) {
      const [comments, attachments, checklist, activity] = await Promise.all([
        KanbanTaskComment.forTask(task).get(),
        KanbanTaskAttachment.forTask(task).get(),
        KanbanTaskChecklistItem.forTask(task).get(),
        KanbanTaskActivityLog.forTask(task).take?.(150).get?.() || KanbanTaskActivityLog.forTask(task).get(),
      ]);
      const commentUsers = await this.userMap(comments.map((comment) => String(value(comment, 'created_by', ''))));
      dto.comments_list = comments.map((comment) => ({ ...maybePlain(comment), id: idOf(comment), author: commentUsers.get(String(value(comment, 'created_by', ''))) || null }));
      dto.attachments_list = attachments.map((attachment) => ({ ...maybePlain(attachment), id: idOf(attachment), download_url: `/admin/kanban/attachments/${encodeURIComponent(idOf(attachment))}/download` }));
      dto.checklist = checklist.map((item) => ({ ...maybePlain(item), id: idOf(item) }));
      dto.activity = activity.map((entry) => ({ ...maybePlain(entry), id: idOf(entry) }));
    }
    return dto;
  }

  async labelsForTask(task) {
    const ids = Array.isArray(value(task, 'label_ids', [])) ? value(task, 'label_ids', []) : [];
    if (!ids.length) return [];
    const rows = await KanbanTaskLabel.query().whereIn('_id', ids.map(objectId)).where('active', true).get();
    return rows.map((label) => ({ ...maybePlain(label), id: idOf(label) }));
  }

  async memberDtos(board) {
    const members = await KanbanBoardMember.forBoard(board).get();
    const users = await this.userMap(members.map((member) => String(value(member, 'user_id', ''))));
    return members.map((member) => this.memberDto(member, users));
  }

  async directTasksFor(actor, { statuses = ['pending', 'accepted'], limit = 100 } = {}) {
    const uid = userId(actor);
    if (!uid) return [];
    const max = Math.max(1, Math.min(250, number(limit, 100)));
    let assignments = await KanbanTaskAssignment.forUser(uid).get();
    assignments = assignments
      .filter((assignment) => statuses.includes(String(value(assignment, 'status', '')).toLowerCase()))
      .slice(0, max * 2);

    const output = [];
    await mapLimit(assignments, 12, async (assignment) => {
      if (output.length >= max) return;
      const task = await findById(KanbanTask, value(assignment, 'task_id', ''));
      if (!task || !(await this.access.canViewTask(actor, task))) return;
      const board = await findById(KanbanBoard, value(task, 'board_id', ''));
      const boardVisible = board ? await this.access.canViewBoard(actor, board) : false;
      output.push({
        assignment: this.assignmentDto(assignment),
        task: await this.taskDto(task, actor),
        board: board ? {
          id: idOf(board),
          title: value(board, 'title', ''),
          visibility: value(board, 'visibility', 'private'),
          accessible: boardVisible,
        } : null,
        direct_only: !boardVisible,
      });
    });

    return output.sort((a, b) => {
      const aTime = new Date(a.task?.updatedAt || a.task?.createdAt || 0).getTime();
      const bTime = new Date(b.task?.updatedAt || b.task?.createdAt || 0).getTime();
      return bTime - aTime;
    }).slice(0, max);
  }

  async ownedTasksFor(actor, { limit = 150 } = {}) {
    const uid = userId(actor);
    if (!uid) return [];
    const max = Math.max(1, Math.min(300, number(limit, 150)));
    const builder = KanbanTask.ownedBy(uid);
    const rows = typeof builder.take === 'function' ? await builder.take(max).get() : (await builder.get()).slice(0, max);
    const output = [];
    for (const task of rows) {
      if (!(await this.access.canViewTask(actor, task))) continue;
      const board = await findById(KanbanBoard, value(task, 'board_id', ''));
      output.push({
        assignment: null,
        task: await this.taskDto(task, actor, { board }),
        board: board ? { id: idOf(board), title: value(board, 'title', ''), visibility: value(board, 'visibility', 'private'), accessible: await this.access.canViewBoard(actor, board) } : null,
        direct_only: false,
        owned: true,
      });
    }
    return output;
  }

  async bootstrap(actor, req = null) {
    await this.ensureDefaultBoards(actor, req);
    const boards = await this.access.visibleBoards(actor, { includePublic: true, includePending: false });
    const pendingBoardInvitations = await KanbanBoardMember
      .forUser(userId(actor))
      .where('status', 'pending')
      .get();

    const [pendingTaskInvites, acceptedAssignments, ownedTasks] = await Promise.all([
      this.directTasksFor(actor, { statuses: ['pending'], limit: 100 }),
      this.directTasksFor(actor, { statuses: ['accepted'], limit: 150 }),
      this.ownedTasksFor(actor, { limit: 150 }),
    ]);

    const boardRows = [];
    for (const board of boards) boardRows.push(await this.boardDto(board, actor));
    const actorId = userId(actor);
    const grouped = {
      owned: boardRows.filter((board) => board.owner_id === actorId),
      shared: boardRows.filter((board) => board.owner_id !== actorId && !['public', 'staff'].includes(board.visibility)),
      staff: boardRows.filter((board) => board.visibility === 'staff'),
      public: boardRows.filter((board) => board.visibility === 'public'),
    };

    const visibleBoardIds = new Set(boardRows.map((board) => String(board.id)));
    const sharedTasks = acceptedAssignments.filter((entry) => entry.direct_only || !visibleBoardIds.has(String(entry.task?.board_id || '')));
    const myTaskMap = new Map();
    for (const entry of [...ownedTasks, ...acceptedAssignments]) myTaskMap.set(String(entry.task?.id || ''), entry);
    const myTasks = [...myTaskMap.values()]
      .sort((a, b) => new Date(b.task?.updatedAt || b.task?.createdAt || 0) - new Date(a.task?.updatedAt || a.task?.createdAt || 0))
      .slice(0, 150);

    const notificationQuery = KanbanNotification.unreadFor(actorId);
    const notifications = typeof notificationQuery.take === 'function'
      ? await notificationQuery.take(30).get()
      : (await notificationQuery.get()).slice(0, 30);

    const boardInvitations = [];
    await mapLimit(pendingBoardInvitations, 12, async (member) => {
      const board = await findById(KanbanBoard, value(member, 'board_id', ''));
      if (!board) return;
      boardInvitations.push({ membership: this.memberDto(member), board: await this.boardDto(board, actor) });
    });

    return {
      current_user: { id: actorId, name: userDisplay(actor), role: userRole(actor), is_admin: isAdmin(actor) },
      boards: boardRows,
      groups: grouped,
      board_invitations: boardInvitations,
      task_invitations: pendingTaskInvites,
      my_tasks: myTasks,
      shared_tasks: sharedTasks,
      users: await this.usersForAssignment(actor),
      notifications: notifications.map((notification) => ({ ...maybePlain(notification), id: idOf(notification) })),
      permissions: { can_create_board: await this.access.canCreateBoard(actor), can_admin: isAdmin(actor) },
    };
  }

  async boardDetail(actor, boardId, req = null, filters = {}) {
    const board = await findById(KanbanBoard, boardId);
    if (!board) throw httpError(404, 'Board not found.', 'KANBAN_BOARD_NOT_FOUND');
    await this.access.assertViewBoard(actor, board);
    const [columns, members, labels, tasks] = await Promise.all([
      KanbanColumn.forBoard(board).get(),
      this.memberDtos(board),
      KanbanTaskLabel.forBoard(board).get(),
      this.listTasks(actor, board, filters),
    ]);
    return {
      board: await this.boardDto(board, actor),
      columns: columns.map((column) => this.columnDto(column)),
      members,
      labels: labels.map((label) => ({ ...maybePlain(label), id: idOf(label) })),
      tasks: tasks.data,
      pagination: tasks.pagination,
    };
  }

  async listTasks(actor, board, filters = {}) {
    await this.access.assertViewBoard(actor, board);
    const limit = Math.max(20, Math.min(500, number(filters.limit, this.taskPageSize)));
    let query = KanbanTask.forBoard(board);
    if (filters.column_id) query = query.where('column_id', objectId(filters.column_id));
    if (filters.status && TASK_STATUSES.includes(filters.status)) query = query.where('status', filters.status);
    if (filters.priority && TASK_PRIORITIES.includes(filters.priority)) query = query.where('priority', filters.priority);
    if (filters.assigned_to) query = query.whereIn('assignee_ids', [String(filters.assigned_to)]);
    if (filters.cursor) query = query.where('_id', '<', objectId(filters.cursor));
    const rows = await query.take(limit + 1).get();
    const visible = [];
    for (const task of rows) {
      if (!(await this.access.canViewTask(actor, task, board))) continue;
      const q = lower(filters.q, 500);
      if (q && !`${lower(value(task, 'title', ''))} ${lower(value(task, 'description', ''))}`.includes(q)) continue;
      if (filters.due === 'today') {
        const due = dateOrNull(value(task, 'due_date', null));
        const now = new Date();
        if (!due || due.toDateString() !== now.toDateString()) continue;
      }
      if (filters.due === 'overdue') {
        const due = dateOrNull(value(task, 'due_date', null));
        if (!due || due >= new Date() || value(task, 'status', '') === 'done') continue;
      }
      visible.push(task);
    }
    const hasMore = visible.length > limit;
    const selected = visible.slice(0, limit);
    const taskIds = selected.map((task) => value(task, '_id'));
    const [assignmentRows, boardLabels] = await Promise.all([
      taskIds.length ? KanbanTaskAssignment.active().whereIn('task_id', taskIds).get() : [],
      KanbanTaskLabel.forBoard(board).get(),
    ]);
    const assignmentsByTask = new Map();
    for (const assignment of assignmentRows) {
      const key = idOf(value(assignment, 'task_id', ''));
      if (!assignmentsByTask.has(key)) assignmentsByTask.set(key, []);
      assignmentsByTask.get(key).push(assignment);
    }
    const users = await this.userMap(assignmentRows.map((assignment) => String(value(assignment, 'user_id', ''))));
    const labelsById = new Map(boardLabels.map((label) => [idOf(label), { ...maybePlain(label), id: idOf(label) }]));
    const data = [];
    for (const task of selected) {
      const labels = (Array.isArray(value(task, 'label_ids', [])) ? value(task, 'label_ids', []) : [])
        .map((id) => labelsById.get(String(id)))
        .filter(Boolean);
      data.push(await this.taskDto(task, actor, {
        board,
        assignments: assignmentsByTask.get(idOf(task)) || [],
        users,
        labels,
      }));
    }
    return { data, pagination: { limit, has_more: hasMore, next_cursor: hasMore ? idOf(selected.at(-1)) : null } };
  }

  async createBoard(actor, payload = {}, req = null) {
    if (!(await this.access.canCreateBoard(actor))) throw httpError(403, 'You cannot create boards.', 'KANBAN_BOARD_CREATE_DENIED');
    const title = clean(payload.title, 140);
    if (!title) throw httpError(422, 'Board title is required.', 'KANBAN_VALIDATION_ERROR');
    const clientRequestId = clean(payload.client_request_id, 200) || null;
    if (clientRequestId) {
      const duplicate = await KanbanBoard.query().where('client_request_id', clientRequestId).first();
      if (duplicate) return duplicate;
    }
    const owner = isAdmin(actor) && payload.owner_id ? await findById(User, payload.owner_id) : actor;
    if (!owner) throw httpError(422, 'Board owner was not found.', 'KANBAN_OWNER_NOT_FOUND');
    const ownerId = userId(owner);
    const visibility = normalizeChoice(payload.visibility, BOARD_VISIBILITIES, 'private');
    if (visibility === 'admin' && !isAdmin(actor)) throw httpError(403, 'Only admins may create admin-only boards.', 'KANBAN_ADMIN_BOARD_DENIED');
    const kind = normalizeChoice(payload.kind, BOARD_KINDS, visibility === 'public' ? 'public' : 'project');
    const slug = `${KanbanBoard.slugify(payload.slug || title)}-${randomUUID().slice(0, 8)}`;
    let board;
    try {
      board = await KanbanBoard.create({
        title,
        slug,
        description: clean(payload.description, 4000),
        owner_id: ownerId,
        kind,
        visibility,
        default_task_visibility: normalizeChoice(payload.default_task_visibility, TASK_VISIBILITIES, visibility === 'public' ? 'public' : 'board'),
        color: clean(payload.color, 32) || 'primary',
        icon: clean(payload.icon, 80) || 'tabler-layout-kanban',
        version: 1,
        client_request_id: clientRequestId,
        settings: payload.settings && typeof payload.settings === 'object' ? payload.settings : {},
        active: true,
        created_by: userId(actor),
        updated_by: userId(actor),
      });
    } catch (error) {
      if (!clientRequestId || !isDuplicateError(error)) throw error;
      board = await KanbanBoard.query().where('client_request_id', clientRequestId).first();
      if (!board) throw error;
    }
    try {
      await this.ensureOwnerMembership(board, owner);
      await this.ensureDefaultColumns(board, owner);
      for (const uid of array(payload.member_ids)) await this.inviteBoardMember(actor, board, { user_id: uid, role: 'member' }, req);
    } catch (error) {
      board.archive(userId(actor));
      await board.save().catch(() => {});
      throw error;
    }
    await this.activity.log({ req, actor, action: 'board.created', board, after: board, message: `Board created: ${title}` });
    await this.realtime.emit('board.created', { board: await this.boardDto(board, actor), board_id: idOf(board) }, { boardId: idOf(board), userIds: [ownerId] });
    return board;
  }

  assertVersion(model, expectedVersion, resourceName = 'resource') {
    if (expectedVersion === undefined || expectedVersion === null || expectedVersion === '') return;
    const current = number(value(model, 'version', 1), 1);
    const expected = number(expectedVersion, current);
    if (current !== expected) throw httpError(409, `The ${resourceName} changed in another session. Reload and try again.`, 'KANBAN_VERSION_CONFLICT', { current, expected });
  }

  async updateBoard(actor, boardId, payload = {}, req = null) {
    const board = await findById(KanbanBoard, boardId);
    if (!board) throw httpError(404, 'Board not found.', 'KANBAN_BOARD_NOT_FOUND');
    await this.access.assertEditBoard(actor, board);
    this.assertVersion(board, payload.version, 'board');
    const before = safePlain(board);
    if (payload.title !== undefined) board.set('title', clean(payload.title, 140));
    if (payload.description !== undefined) board.set('description', clean(payload.description, 4000));
    if (payload.color !== undefined) board.set('color', clean(payload.color, 32) || 'primary');
    if (payload.icon !== undefined) board.set('icon', clean(payload.icon, 80) || 'tabler-layout-kanban');
    if (payload.default_task_visibility !== undefined) board.set('default_task_visibility', normalizeChoice(payload.default_task_visibility, TASK_VISIBILITIES, value(board, 'default_task_visibility', 'board')));
    if (payload.visibility !== undefined) {
      const visibility = normalizeChoice(payload.visibility, BOARD_VISIBILITIES, value(board, 'visibility', 'private'));
      if (visibility === 'admin' && !isAdmin(actor)) throw httpError(403, 'Only admins may use admin-only visibility.', 'KANBAN_ADMIN_BOARD_DENIED');
      board.set('visibility', visibility);
    }
    if (payload.owner_id !== undefined && String(payload.owner_id) !== String(value(board, 'owner_id', ''))) {
      if (!isAdmin(actor)) throw httpError(403, 'Only an admin may transfer board ownership.', 'KANBAN_OWNER_TRANSFER_DENIED');
      const nextOwner = await findById(User, payload.owner_id);
      if (!nextOwner) throw httpError(422, 'New board owner was not found.', 'KANBAN_OWNER_NOT_FOUND');
      board.set('owner_id', userId(nextOwner));
      await this.ensureOwnerMembership(board, nextOwner);
    }
    board.set('updated_by', userId(actor)).bumpVersion();
    await board.save();
    await this.activity.log({ req, actor, action: 'board.updated', board, before, after: board, message: `Board updated: ${value(board, 'title', '')}` });
    await this.realtime.emit('board.updated', { board_id: idOf(board), version: value(board, 'version', 1) }, { boardId: idOf(board) });
    return board;
  }

  async archiveBoard(actor, boardId, req = null) {
    const board = await findById(KanbanBoard, boardId);
    if (!board) throw httpError(404, 'Board not found.', 'KANBAN_BOARD_NOT_FOUND');
    await this.access.assertManageBoard(actor, board);
    if (value(board, 'system_key', null)) throw httpError(409, 'Default private/public boards cannot be archived.', 'KANBAN_SYSTEM_BOARD');
    const before = safePlain(board);
    board.archive(userId(actor));
    await board.save();
    await this.activity.log({ req, actor, action: 'board.archived', board, before, after: board, message: `Board archived: ${value(board, 'title', '')}` });
    await this.realtime.emit('board.archived', { board_id: idOf(board) }, { boardId: idOf(board) });
    return board;
  }

  async inviteBoardMember(actor, boardOrId, payload = {}, req = null) {
    const board = typeof boardOrId === 'object' ? boardOrId : await findById(KanbanBoard, boardOrId);
    if (!board) throw httpError(404, 'Board not found.', 'KANBAN_BOARD_NOT_FOUND');
    await this.access.assertManageBoard(actor, board);
    const user = await findById(User, payload.user_id);
    if (!user || value(user, 'status', 'active') !== 'active') throw httpError(422, 'The invited user is not available.', 'KANBAN_MEMBER_NOT_FOUND');
    const uid = userId(user);
    const role = normalizeChoice(payload.role, MEMBER_ROLES, 'member');
    if (role === 'owner' && !isAdmin(actor)) throw httpError(403, 'Only admins may assign the owner role.', 'KANBAN_OWNER_ROLE_DENIED');
    let member = await KanbanBoardMember.query().where('board_id', idOf(board)).where('user_id', uid).first();
    const owner = String(value(board, 'owner_id', '')) === uid;
    if (!member) {
      member = await KanbanBoardMember.create({
        board_id: value(board, '_id'), user_id: uid, role: owner ? 'owner' : role,
        status: owner ? 'accepted' : 'pending', invited_by: userId(actor), invited_at: new Date(),
        responded_at: owner ? new Date() : null, accepted_at: owner ? new Date() : null, active: true,
      });
    } else {
      member.set('role', owner ? 'owner' : role).set('status', owner ? 'accepted' : 'pending').set('invited_by', userId(actor)).set('invited_at', new Date()).set('active', true);
      if (owner) member.accept();
      await member.save();
    }
    this.access.invalidateBoard(idOf(board), uid);
    await this.notifications.create({
      userId: uid, board, type: 'board.invited', title: `Invitation to ${value(board, 'title', 'a board')}`,
      body: `${userDisplay(actor)} invited you as ${role}.`, actionUrl: `/app-kanban?board=${encodeURIComponent(idOf(board))}`,
      dedupeKey: `board-invite:${idOf(board)}:${uid}:${Date.now()}`,
    });
    await this.activity.log({ req, actor, action: 'board.member.invited', board, after: member, message: `${userDisplay(user)} invited to the board.`, metadata: { invited_user_id: uid, role } });
    await this.realtime.emit('board.member.invited', { board_id: idOf(board), user_id: uid, role }, { boardId: idOf(board), userIds: [uid] });
    return member;
  }

  async updateBoardMember(actor, boardId, targetUserId, payload = {}, req = null) {
    const board = await findById(KanbanBoard, boardId);
    if (!board) throw httpError(404, 'Board not found.', 'KANBAN_BOARD_NOT_FOUND');
    await this.access.assertManageBoard(actor, board);
    const member = await KanbanBoardMember.query().where('board_id', idOf(board)).where('user_id', String(targetUserId)).first();
    if (!member) throw httpError(404, 'Board member not found.', 'KANBAN_MEMBER_NOT_FOUND');
    const role = normalizeChoice(payload.role, MEMBER_ROLES, value(member, 'role', 'member'));
    if (role === 'owner' && !isAdmin(actor)) throw httpError(403, 'Only admins may assign the owner role.', 'KANBAN_OWNER_ROLE_DENIED');
    member.set('role', role);
    if (payload.status && ['accepted', 'declined', 'revoked'].includes(payload.status)) member.set('status', payload.status);
    await member.save();
    this.access.invalidateBoard(idOf(board), targetUserId);
    await this.activity.log({ req, actor, action: 'board.member.updated', board, after: member, message: `Board member updated: ${targetUserId}` });
    await this.realtime.emit('board.member.updated', { board_id: idOf(board), user_id: String(targetUserId), role }, { boardId: idOf(board), userIds: [String(targetUserId)] });
    return member;
  }

  async removeBoardMember(actor, boardId, targetUserId, req = null) {
    const board = await findById(KanbanBoard, boardId);
    if (!board) throw httpError(404, 'Board not found.', 'KANBAN_BOARD_NOT_FOUND');
    await this.access.assertManageBoard(actor, board);
    if (String(value(board, 'owner_id', '')) === String(targetUserId)) throw httpError(409, 'The board owner cannot be removed.', 'KANBAN_OWNER_REMOVE_DENIED');
    const member = await KanbanBoardMember.query().where('board_id', idOf(board)).where('user_id', String(targetUserId)).first();
    if (!member) throw httpError(404, 'Board member not found.', 'KANBAN_MEMBER_NOT_FOUND');
    member.revoke();
    await member.save();
    this.access.invalidateBoard(idOf(board), targetUserId);
    await this.activity.log({ req, actor, action: 'board.member.removed', board, before: member, message: `Board member removed: ${targetUserId}` });
    await this.realtime.emit('board.member.removed', { board_id: idOf(board), user_id: String(targetUserId) }, { boardId: idOf(board), userIds: [String(targetUserId)] });
    return member;
  }

  async respondBoardInvitation(actor, boardId, response, req = null) {
    const board = await findById(KanbanBoard, boardId);
    if (!board) throw httpError(404, 'Board not found.', 'KANBAN_BOARD_NOT_FOUND');
    const member = await KanbanBoardMember.query().where('board_id', idOf(board)).where('user_id', userId(actor)).where('active', true).first();
    if (!member || value(member, 'status', '') !== 'pending') throw httpError(404, 'Board invitation not found.', 'KANBAN_INVITATION_NOT_FOUND');
    const normalized = normalizeChoice(response, INVITATION_RESPONSES, 'declined');
    if (normalized === 'accepted') member.accept(); else member.decline();
    await member.save();
    this.access.invalidateBoard(idOf(board), userId(actor));
    await this.activity.log({ req, actor, action: `board.member.${normalized}`, board, after: member, message: `${userDisplay(actor)} ${normalized} the board invitation.` });
    await this.realtime.emit(`board.member.${normalized}`, { board_id: idOf(board), user_id: userId(actor) }, { boardId: idOf(board), userIds: [String(value(board, 'owner_id', ''))] });
    return member;
  }

  async createColumn(actor, boardId, payload = {}, req = null) {
    const board = await findById(KanbanBoard, boardId);
    if (!board) throw httpError(404, 'Board not found.', 'KANBAN_BOARD_NOT_FOUND');
    await this.access.assertEditBoard(actor, board);
    const title = clean(payload.title, 120);
    if (!title) throw httpError(422, 'Column title is required.', 'KANBAN_VALIDATION_ERROR');
    const columns = await KanbanColumn.forBoard(board).get();
    const column = await KanbanColumn.create({
      board_id: value(board, '_id'), title, key: `${KanbanColumn.slugify(title)}-${randomUUID().slice(0, 5)}`,
      color: COLUMN_COLORS.includes(payload.color) ? payload.color : 'secondary',
      position: number(payload.position, (columns.length + 1) * 10),
      wip_limit: Math.max(0, number(payload.wip_limit, 0)), is_done: bool(payload.is_done, false),
      active: true, created_by: userId(actor), updated_by: userId(actor),
    });
    board.bumpVersion().set('updated_by', userId(actor)); await board.save();
    await this.activity.log({ req, actor, action: 'column.created', board, after: column, message: `Column created: ${title}` });
    await this.realtime.emit('column.created', { board_id: idOf(board), column: this.columnDto(column) }, { boardId: idOf(board) });
    return column;
  }

  async updateColumn(actor, columnId, payload = {}, req = null) {
    const column = await findById(KanbanColumn, columnId);
    if (!column) throw httpError(404, 'Column not found.', 'KANBAN_COLUMN_NOT_FOUND');
    const board = await findById(KanbanBoard, value(column, 'board_id', ''));
    await this.access.assertEditBoard(actor, board);
    this.assertVersion(column, payload.version, 'column');
    const before = safePlain(column);
    if (payload.title !== undefined) column.set('title', clean(payload.title, 120));
    if (payload.color !== undefined) column.set('color', COLUMN_COLORS.includes(payload.color) ? payload.color : value(column, 'color', 'secondary'));
    if (payload.wip_limit !== undefined) column.set('wip_limit', Math.max(0, number(payload.wip_limit, 0)));
    if (payload.is_done !== undefined) column.set('is_done', bool(payload.is_done, false));
    column.set('updated_by', userId(actor)).bumpVersion();
    await column.save();
    await this.activity.log({ req, actor, action: 'column.updated', board, before, after: column, message: `Column updated: ${value(column, 'title', '')}` });
    await this.realtime.emit('column.updated', { board_id: idOf(board), column: this.columnDto(column) }, { boardId: idOf(board) });
    return column;
  }

  async archiveColumn(actor, columnId, req = null) {
    const column = await findById(KanbanColumn, columnId);
    if (!column) throw httpError(404, 'Column not found.', 'KANBAN_COLUMN_NOT_FOUND');
    const board = await findById(KanbanBoard, value(column, 'board_id', ''));
    await this.access.assertManageBoard(actor, board);
    const tasks = await KanbanTask.forColumn(column).get();
    if (tasks.length) throw httpError(409, 'Move or archive the tasks in this column first.', 'KANBAN_COLUMN_NOT_EMPTY');
    column.archive(userId(actor)); await column.save();
    await this.activity.log({ req, actor, action: 'column.archived', board, before: column, message: `Column archived: ${value(column, 'title', '')}` });
    await this.realtime.emit('column.archived', { board_id: idOf(board), column_id: idOf(column) }, { boardId: idOf(board) });
    return column;
  }

  async createLabel(actor, boardId, payload = {}, req = null) {
    const board = await findById(KanbanBoard, boardId);
    if (!board) throw httpError(404, 'Board not found.', 'KANBAN_BOARD_NOT_FOUND');
    await this.access.assertEditBoard(actor, board);
    const name = clean(payload.name, 60);
    if (!name) throw httpError(422, 'Label name is required.', 'KANBAN_VALIDATION_ERROR');
    let label = await KanbanTaskLabel.query().where('board_id', idOf(board)).where('name', name).first();
    if (label) {
      label.set('active', true).set('color', clean(payload.color, 32) || value(label, 'color', 'primary')).set('description', clean(payload.description, 500));
      await label.save();
    } else {
      label = await KanbanTaskLabel.create({
        board_id: value(board, '_id'), name, color: clean(payload.color, 32) || 'primary',
        description: clean(payload.description, 500), created_by: userId(actor), active: true,
      });
    }
    await this.activity.log({ req, actor, action: 'label.created', board, after: label, message: `Label created: ${name}` });
    await this.realtime.emit('label.created', { board_id: idOf(board), label_id: idOf(label) }, { boardId: idOf(board) });
    return label;
  }

  async updateLabel(actor, labelId, payload = {}, req = null) {
    const label = await findById(KanbanTaskLabel, labelId);
    if (!label) throw httpError(404, 'Label not found.', 'KANBAN_LABEL_NOT_FOUND');
    const board = await findById(KanbanBoard, value(label, 'board_id', ''));
    await this.access.assertEditBoard(actor, board);
    const before = safePlain(label);
    if (payload.name !== undefined) label.set('name', clean(payload.name, 60));
    if (payload.color !== undefined) label.set('color', clean(payload.color, 32) || 'primary');
    if (payload.description !== undefined) label.set('description', clean(payload.description, 500));
    await label.save();
    await this.activity.log({ req, actor, action: 'label.updated', board, before, after: label, message: `Label updated: ${value(label, 'name', '')}` });
    await this.realtime.emit('label.updated', { board_id: idOf(board), label_id: idOf(label) }, { boardId: idOf(board) });
    return label;
  }

  async archiveLabel(actor, labelId, req = null) {
    const label = await findById(KanbanTaskLabel, labelId);
    if (!label) throw httpError(404, 'Label not found.', 'KANBAN_LABEL_NOT_FOUND');
    const board = await findById(KanbanBoard, value(label, 'board_id', ''));
    await this.access.assertEditBoard(actor, board);
    label.archive(); await label.save();
    await this.activity.log({ req, actor, action: 'label.archived', board, before: label, message: `Label archived: ${value(label, 'name', '')}` });
    await this.realtime.emit('label.archived', { board_id: idOf(board), label_id: idOf(label) }, { boardId: idOf(board) });
    return label;
  }

  async resolveBoardColumn(board, requestedColumnId = '', { allowDefault = false, status = 'todo' } = {}) {
    const boardId = idOf(board);
    const requested = clean(requestedColumnId, 200);
    let column = null;

    if (requested) {
      // Resolve by _id and board_id in the same query. This prevents a valid
      // column from a different board from being accepted and avoids fragile
      // ObjectId-vs-string comparisons in application code.
      try {
        column = await KanbanColumn
          .active()
          .where('_id', objectId(requested))
          .where('board_id', value(board, '_id'))
          .first();
      } catch {}

      // Allow a stable column key as a defensive/API-friendly fallback.
      if (!column) {
        try {
          column = await KanbanColumn
            .forBoard(board)
            .where('key', KanbanColumn.slugify(requested))
            .first();
        } catch {}
      }
    }

    if (!column && !requested && allowDefault) {
      const columns = await KanbanColumn.forBoard(board).get();
      const requestedStatus = normalizeChoice(status, TASK_STATUSES, 'todo');
      const desiredKey = requestedStatus.replace(/_/g, '-');

      column = requestedStatus === 'done'
        ? columns.find((entry) => value(entry, 'is_done', false))
        : columns.find((entry) => value(entry, 'key', '') === desiredKey);

      column ||= columns[0] || null;
    }

    if (!column) {
      throw httpError(422, 'A valid board column is required.', 'KANBAN_COLUMN_INVALID', {
        board_id: boardId,
        column_id: requested || null,
      });
    }

    const columnBoardId = idOf(value(column, 'board_id', ''));
    if (!columnBoardId || columnBoardId !== boardId) {
      throw httpError(422, 'The selected column does not belong to the selected board.', 'KANBAN_COLUMN_INVALID', {
        board_id: boardId,
        column_id: idOf(column),
        column_board_id: columnBoardId || null,
      });
    }

    return column;
  }

  async resolveTaskLabels(actor, board, payload = {}, req = null) {
    const requestedIds = [];
    const requestedNames = [...array(payload.label_names || payload.labels)];

    for (const token of array(payload.label_ids)) {
      if (token.startsWith('__new__:')) {
        try { requestedNames.push(decodeURIComponent(token.slice('__new__:'.length))); }
        catch { requestedNames.push(token.slice('__new__:'.length)); }
      } else {
        requestedIds.push(token);
      }
    }

    const boardLabels = await KanbanTaskLabel.forBoard(board).get();
    const byId = new Map(boardLabels.map((label) => [idOf(label), label]));
    const byName = new Map(boardLabels.map((label) => [lower(value(label, 'name', ''), 60), label]));
    const resolved = [];

    for (const labelId of requestedIds) {
      const label = byId.get(idOf(labelId));
      if (!label) {
        throw httpError(422, 'One or more selected labels do not belong to this board.', 'KANBAN_LABEL_INVALID', {
          board_id: idOf(board),
          label_id: labelId,
        });
      }
      resolved.push(idOf(label));
    }

    const names = [...new Set(requestedNames.map((name) => clean(name, 60)).filter(Boolean))];
    if (names.length) {
      const canCreateLabels = await this.access.canEditBoard(actor, board);

      for (const name of names) {
        const key = lower(name, 60);
        let label = byName.get(key) || null;

        if (!label) {
          if (!canCreateLabels) {
            throw httpError(403, 'Only a board owner, manager, editor, or admin can create new labels.', 'KANBAN_LABEL_CREATE_DENIED', {
              label: name,
            });
          }

          label = await KanbanTaskLabel.create({
            board_id: value(board, '_id'),
            name,
            color: clean(payload.new_label_color, 32) || 'primary',
            description: '',
            created_by: userId(actor),
            active: true,
          });
          byName.set(key, label);
          byId.set(idOf(label), label);

          await this.activity.log({
            req,
            actor,
            action: 'label.created',
            board,
            after: label,
            message: `Label created: ${name}`,
            metadata: { source: 'task-form' },
          });
        }

        resolved.push(idOf(label));
      }
    }

    return [...new Set(resolved.filter(Boolean))];
  }

  async validateUsers(ids = []) {
    const users = [];
    for (const uid of array(ids)) {
      const user = await findById(User, uid);
      if (!user || value(user, 'status', 'active') !== 'active') throw httpError(422, `User ${uid} is not available.`, 'KANBAN_ASSIGNEE_NOT_FOUND');
      users.push(user);
    }
    return users;
  }

  async syncAssignments(actor, board, task, payloadAssignments = [], req = null) {
    const normalized = [];
    for (const item of Array.isArray(payloadAssignments) ? payloadAssignments : []) {
      const userIdValue = typeof item === 'string' ? item : item?.user_id || item?.id;
      if (!userIdValue) continue;
      normalized.push({ user_id: String(userIdValue), role: normalizeChoice(item?.role, ASSIGNMENT_ROLES, 'assignee') });
    }
    const compact = [...new Map(normalized.map((item) => [item.user_id, item])).values()];
    await this.validateUsers(compact.map((item) => item.user_id));
    const existing = await KanbanTaskAssignment.forTask(task).get();
    const existingMap = new Map(existing.map((assignment) => [String(value(assignment, 'user_id', '')), assignment]));
    const nextIds = new Set(compact.map((item) => item.user_id));
    const boardMembers = await KanbanBoardMember.forBoard(board).where('status', 'accepted').get();
    const acceptedBoardIds = new Set(boardMembers.map((member) => String(value(member, 'user_id', ''))));
    acceptedBoardIds.add(String(value(board, 'owner_id', '')));

    for (const item of compact) {
      let assignment = existingMap.get(item.user_id);
      const initialStatus = acceptedBoardIds.has(item.user_id) ? 'accepted' : 'pending';
      if (!assignment) {
        assignment = await KanbanTaskAssignment.create({
          task_id: value(task, '_id'), board_id: value(board, '_id'), user_id: item.user_id,
          role: item.role, status: initialStatus, assigned_by: userId(actor), invited_by: userId(actor),
          invited_at: new Date(), responded_at: initialStatus === 'accepted' ? new Date() : null,
          accepted_at: initialStatus === 'accepted' ? new Date() : null, active: true,
        });
      } else {
        assignment.set('role', item.role).set('active', true).set('assigned_by', userId(actor));
        if (['declined', 'revoked'].includes(value(assignment, 'status', ''))) {
          assignment.set('status', initialStatus).set('invited_by', userId(actor)).set('invited_at', new Date()).set('responded_at', initialStatus === 'accepted' ? new Date() : null);
        }
        await assignment.save();
      }
      this.access.invalidateTask(idOf(task), item.user_id);
      if (initialStatus === 'pending') {
        await this.notifications.create({
          userId: item.user_id, board, task, type: 'task.invited', title: `Task invitation: ${value(task, 'title', '')}`,
          body: `${userDisplay(actor)} invited you as ${item.role}.`, actionUrl: actionUrlForTask(task),
          dedupeKey: `task-invite:${idOf(task)}:${item.user_id}:${Date.now()}`,
        });
      } else {
        await this.notifications.create({
          userId: item.user_id, board, task, type: 'task.assigned', title: `Task assigned: ${value(task, 'title', '')}`,
          body: `${userDisplay(actor)} assigned you to a task.`, actionUrl: actionUrlForTask(task),
          dedupeKey: `task-assigned:${idOf(task)}:${item.user_id}:${value(task, 'version', 1)}`,
        });
      }
    }

    for (const assignment of existing) {
      const uid = String(value(assignment, 'user_id', ''));
      if (nextIds.has(uid)) continue;
      assignment.revoke(); await assignment.save(); this.access.invalidateTask(idOf(task), uid);
    }

    const activeAssignments = await KanbanTaskAssignment.forTask(task).get();
    const participantIds = activeAssignments.filter((row) => ['pending', 'accepted'].includes(value(row, 'status', ''))).map((row) => String(value(row, 'user_id', '')));
    const assigneeIds = activeAssignments.filter((row) => value(row, 'role', '') === 'assignee' && ['pending', 'accepted'].includes(value(row, 'status', ''))).map((row) => String(value(row, 'user_id', '')));
    task.set('participant_ids', [...new Set(participantIds)]).set('assignee_ids', [...new Set(assigneeIds)]).set('assigned_to', [...new Set(assigneeIds)]);
    await task.save();
    return activeAssignments;
  }

  async createTask(actor, payload = {}, req = null) {
    const board = await findById(KanbanBoard, payload.board_id);
    if (!board) throw httpError(404, 'Board not found.', 'KANBAN_BOARD_NOT_FOUND');
    await this.access.assertCreateTask(actor, board);
    const column = await this.resolveBoardColumn(board, payload.column_id, {
      allowDefault: true,
      status: payload.status,
    });
    const title = clean(payload.title, 220);
    if (!title) throw httpError(422, 'Task title is required.', 'KANBAN_VALIDATION_ERROR');
    const clientRequestId = clean(payload.client_request_id, 200) || null;
    if (clientRequestId) {
      const duplicate = await KanbanTask.query().where('client_request_id', clientRequestId).first();
      if (duplicate) return duplicate;
    }
    const owner = isAdmin(actor) && payload.owner_id ? await findById(User, payload.owner_id) : actor;
    if (!owner) throw httpError(422, 'Task owner was not found.', 'KANBAN_OWNER_NOT_FOUND');
    const visibility = normalizeChoice(payload.visibility, TASK_VISIBILITIES, value(board, 'default_task_visibility', 'board'));
    if (visibility === 'public' && value(board, 'visibility', '') !== 'public') throw httpError(422, 'Public tasks must belong to a public board.', 'KANBAN_PUBLIC_TASK_INVALID');
    if (array(payload.assignments || payload.assigned_to).length && !(await this.access.canAssignTask(actor, board, board))) {
      throw httpError(403, 'You cannot assign users to tasks on this board.', 'KANBAN_ASSIGN_DENIED');
    }
    const labelIds = await this.resolveTaskLabels(actor, board, payload, req);
    const count = await KanbanTask.forColumn(column).count();
    let task;
    try {
      task = await KanbanTask.create({
        board_id: value(board, '_id'), column_id: value(column, '_id'), title,
        slug: `${KanbanTask.slugify(title)}-${randomUUID().slice(0, 7)}`,
        description: clean(payload.description, 20_000), owner_id: userId(owner), visibility,
        position: number(payload.position, (count + 1) * 10),
        status: normalizeChoice(payload.status, TASK_STATUSES, value(column, 'is_done', false) ? 'done' : 'todo'),
        priority: normalizeChoice(payload.priority, TASK_PRIORITIES, 'normal'),
        start_date: dateOrNull(payload.start_date), due_date: dateOrNull(payload.due_date),
        label_ids: labelIds, watcher_ids: array(payload.watcher_ids),
        version: 1, client_request_id: clientRequestId,
        public_slug: visibility === 'public' ? `${KanbanTask.slugify(title)}-${randomUUID().slice(0, 8)}` : null,
        published_at: visibility === 'public' ? new Date() : null,
        active: true, created_by: userId(actor), updated_by: userId(actor),
      });
    } catch (error) {
      if (!clientRequestId || !isDuplicateError(error)) throw error;
      task = await KanbanTask.query().where('client_request_id', clientRequestId).first();
      if (!task) throw error;
    }
    try {
      const assignmentPayload = Array.isArray(payload.assignments)
        ? payload.assignments
        : array(payload.assigned_to).map((uid) => ({ user_id: uid, role: 'assignee' }));
      await this.syncAssignments(actor, board, task, assignmentPayload, req);
    } catch (error) {
      task.archive(userId(actor)); await task.save().catch(() => {}); throw error;
    }
    await this.activity.log({ req, actor, action: 'task.created', board, task, after: task, message: `Task created: ${title}` });
    await this.realtime.emit('task.created', { board_id: idOf(board), task: await this.taskDto(task, actor) }, { boardId: idOf(board), userIds: value(task, 'participant_ids', []) });
    return task;
  }

  async updateTask(actor, taskId, payload = {}, req = null) {
    const task = await findById(KanbanTask, taskId);
    if (!task) throw httpError(404, 'Task not found.', 'KANBAN_TASK_NOT_FOUND');
    let board = await findById(KanbanBoard, value(task, 'board_id', ''));
    await this.access.assertEditTask(actor, task, board);
    this.assertVersion(task, payload.version, 'task');
    const before = safePlain(task);
    if (payload.board_id && String(payload.board_id) !== idOf(board)) {
      if (!isAdmin(actor)) throw httpError(403, 'Only admins may move tasks between boards.', 'KANBAN_CROSS_BOARD_MOVE_DENIED');
      const targetBoard = await findById(KanbanBoard, payload.board_id);
      await this.access.assertEditBoard(actor, targetBoard);
      board = targetBoard;
      task.set('board_id', value(targetBoard, '_id'));
    }
    if (payload.column_id) {
      const column = await this.resolveBoardColumn(board, payload.column_id, { allowDefault: false, status: payload.status });
      task.set('column_id', value(column, '_id'));
      if (value(column, 'is_done', false) && value(task, 'status', '') !== 'done') task.complete(userId(actor));
    }
    if (payload.title !== undefined) task.set('title', clean(payload.title, 220));
    if (payload.description !== undefined) task.set('description', clean(payload.description, 20_000));
    if (payload.visibility !== undefined) {
      const visibility = normalizeChoice(payload.visibility, TASK_VISIBILITIES, value(task, 'visibility', 'board'));
      if (visibility === 'public' && value(board, 'visibility', '') !== 'public') throw httpError(422, 'Public tasks must belong to a public board.', 'KANBAN_PUBLIC_TASK_INVALID');
      task.set('visibility', visibility).set('published_at', visibility === 'public' ? (value(task, 'published_at', null) || new Date()) : null);
    }
    if (payload.status !== undefined) {
      const status = normalizeChoice(payload.status, TASK_STATUSES, value(task, 'status', 'todo'));
      if (status === 'done' && value(task, 'status', '') !== 'done') task.complete(userId(actor));
      else if (status !== 'done' && value(task, 'status', '') === 'done') task.reopen().set('status', status);
      else task.set('status', status);
    }
    if (payload.priority !== undefined) task.set('priority', normalizeChoice(payload.priority, TASK_PRIORITIES, value(task, 'priority', 'normal')));
    if (payload.start_date !== undefined) task.set('start_date', dateOrNull(payload.start_date));
    if (payload.due_date !== undefined) task.set('due_date', dateOrNull(payload.due_date));
    if (payload.label_ids !== undefined || payload.label_names !== undefined || payload.labels !== undefined) {
      task.set('label_ids', await this.resolveTaskLabels(actor, board, payload, req));
    }
    if (payload.watcher_ids !== undefined) task.set('watcher_ids', array(payload.watcher_ids));
    if (payload.owner_id !== undefined && String(payload.owner_id) !== String(value(task, 'owner_id', ''))) {
      if (!isAdmin(actor)) throw httpError(403, 'Only admins may change task ownership.', 'KANBAN_TASK_OWNER_DENIED');
      const nextOwner = await findById(User, payload.owner_id);
      if (!nextOwner) throw httpError(422, 'Task owner was not found.', 'KANBAN_OWNER_NOT_FOUND');
      task.set('owner_id', userId(nextOwner));
    }
    task.set('updated_by', userId(actor)).bumpVersion();
    await task.save();
    if (payload.assignments !== undefined || payload.assigned_to !== undefined) {
      if (!(await this.access.canAssignTask(actor, task, board))) throw httpError(403, 'You cannot assign users to this task.', 'KANBAN_ASSIGN_DENIED');
      const assignmentPayload = Array.isArray(payload.assignments)
        ? payload.assignments
        : array(payload.assigned_to).map((uid) => ({ user_id: uid, role: 'assignee' }));
      await this.syncAssignments(actor, board, task, assignmentPayload, req);
    }
    await this.activity.log({ req, actor, action: before.column_id !== idOf(value(task, 'column_id', '')) ? 'task.moved' : 'task.updated', board, task, before, after: task, message: `Task updated: ${value(task, 'title', '')}` });
    await this.realtime.emit('task.updated', { board_id: idOf(board), task_id: idOf(task), version: value(task, 'version', 1) }, { boardId: idOf(board), userIds: value(task, 'participant_ids', []) });
    return task;
  }

  async archiveTask(actor, taskId, req = null) {
    const task = await findById(KanbanTask, taskId);
    if (!task) throw httpError(404, 'Task not found.', 'KANBAN_TASK_NOT_FOUND');
    const board = await findById(KanbanBoard, value(task, 'board_id', ''));
    await this.access.assertArchiveTask(actor, task, board);
    const before = safePlain(task);
    task.archive(userId(actor)); await task.save();
    await this.activity.log({ req, actor, action: 'task.archived', board, task, before, after: task, message: `Task archived: ${value(task, 'title', '')}` });
    await this.realtime.emit('task.archived', { board_id: idOf(board), task_id: idOf(task) }, { boardId: idOf(board), userIds: value(task, 'participant_ids', []) });
    return task;
  }

  async respondTaskInvitation(actor, taskId, response, req = null) {
    const task = await findById(KanbanTask, taskId);
    if (!task) throw httpError(404, 'Task not found.', 'KANBAN_TASK_NOT_FOUND');
    const board = await findById(KanbanBoard, value(task, 'board_id', ''));
    const assignment = await KanbanTaskAssignment.query().where('task_id', idOf(task)).where('user_id', userId(actor)).where('active', true).first();
    if (!assignment || value(assignment, 'status', '') !== 'pending') throw httpError(404, 'Task invitation not found.', 'KANBAN_INVITATION_NOT_FOUND');
    const normalized = normalizeChoice(response, INVITATION_RESPONSES, 'declined');
    if (normalized === 'accepted') assignment.accept(); else assignment.decline();
    await assignment.save();
    this.access.invalidateTask(idOf(task), userId(actor));
    await this.activity.log({ req, actor, action: `task.assignment.${normalized}`, board, task, after: assignment, message: `${userDisplay(actor)} ${normalized} the task invitation.` });
    await this.realtime.emit(`task.assignment.${normalized}`, { board_id: idOf(board), task_id: idOf(task), user_id: userId(actor) }, { boardId: idOf(board), userIds: [String(value(task, 'owner_id', ''))] });
    return assignment;
  }

  async taskDetail(actor, taskId) {
    const task = await findById(KanbanTask, taskId);
    if (!task) throw httpError(404, 'Task not found.', 'KANBAN_TASK_NOT_FOUND');
    const board = await findById(KanbanBoard, value(task, 'board_id', ''));
    await this.access.assertViewTask(actor, task, board);
    return this.taskDto(task, actor, { detailed: true });
  }

  async addComment(actor, taskId, payload = {}, req = null) {
    const task = await findById(KanbanTask, taskId);
    if (!task) throw httpError(404, 'Task not found.', 'KANBAN_TASK_NOT_FOUND');
    const board = await findById(KanbanBoard, value(task, 'board_id', ''));
    if (!(await this.access.canComment(actor, task, board))) throw httpError(403, 'You cannot comment on this task.', 'KANBAN_COMMENT_DENIED');
    const body = clean(payload.body, 8000);
    if (!body) throw httpError(422, 'Comment body is required.', 'KANBAN_VALIDATION_ERROR');
    const mentions = array(payload.mentioned_user_ids);
    const comment = await KanbanTaskComment.create({ task_id: value(task, '_id'), board_id: value(board, '_id'), body, mentioned_user_ids: mentions, created_by: userId(actor), active: true });
    task.set('comment_count', number(value(task, 'comment_count', 0)) + 1).bumpVersion(); await task.save();
    for (const uid of mentions) await this.notifications.create({ userId: uid, board, task, type: 'task.mentioned', title: 'You were mentioned in a task', body: body.slice(0, 220), actionUrl: actionUrlForTask(task), dedupeKey: `mention:${idOf(comment)}:${uid}` });
    await this.activity.log({ req, actor, action: 'comment.added', board, task, after: comment, message: `${userDisplay(actor)} added a comment.` });
    await this.realtime.emit('comment.added', { board_id: idOf(board), task_id: idOf(task), comment_id: idOf(comment) }, { boardId: idOf(board), userIds: [...mentions, ...value(task, 'participant_ids', [])] });
    return comment;
  }

  async addChecklistItem(actor, taskId, payload = {}, req = null) {
    const task = await findById(KanbanTask, taskId);
    if (!task) throw httpError(404, 'Task not found.', 'KANBAN_TASK_NOT_FOUND');
    const board = await findById(KanbanBoard, value(task, 'board_id', ''));
    await this.access.assertEditTask(actor, task, board);
    const title = clean(payload.title, 300);
    if (!title) throw httpError(422, 'Checklist item title is required.', 'KANBAN_VALIDATION_ERROR');
    const count = await KanbanTaskChecklistItem.forTask(task).count();
    const item = await KanbanTaskChecklistItem.create({
      task_id: value(task, '_id'), board_id: value(board, '_id'), title,
      position: number(payload.position, (count + 1) * 10), assigned_to: clean(payload.assigned_to, 200),
      due_date: dateOrNull(payload.due_date), created_by: userId(actor), active: true,
    });
    task.set('checklist_total', number(value(task, 'checklist_total', 0)) + 1).bumpVersion(); await task.save();
    await this.activity.log({ req, actor, action: 'checklist.added', board, task, after: item, message: `Checklist item added: ${title}` });
    await this.realtime.emit('checklist.added', { board_id: idOf(board), task_id: idOf(task), item_id: idOf(item) }, { boardId: idOf(board) });
    return item;
  }

  async toggleChecklistItem(actor, taskId, itemId, req = null) {
    const task = await findById(KanbanTask, taskId);
    const item = await findById(KanbanTaskChecklistItem, itemId);
    if (!task || !item || idOf(value(item, 'task_id', '')) !== idOf(task)) throw httpError(404, 'Checklist item not found.', 'KANBAN_CHECKLIST_NOT_FOUND');
    const board = await findById(KanbanBoard, value(task, 'board_id', ''));
    await this.access.assertEditTask(actor, task, board);
    if (value(item, 'done', false)) item.markOpen(); else item.markDone(userId(actor));
    await item.save();
    const all = await KanbanTaskChecklistItem.forTask(task).get();
    task.set('checklist_total', all.length).set('checklist_done', all.filter((row) => value(row, 'done', false)).length).bumpVersion(); await task.save();
    await this.activity.log({ req, actor, action: 'checklist.toggled', board, task, after: item, message: `Checklist item ${value(item, 'done', false) ? 'completed' : 'reopened'}.` });
    await this.realtime.emit('checklist.toggled', { board_id: idOf(board), task_id: idOf(task), item_id: idOf(item), done: value(item, 'done', false) }, { boardId: idOf(board) });
    return item;
  }

  async uploadAttachments(actor, taskId, req = null) {
    const task = await findById(KanbanTask, taskId);
    if (!task) throw httpError(404, 'Task not found.', 'KANBAN_TASK_NOT_FOUND');
    const board = await findById(KanbanBoard, value(task, 'board_id', ''));
    if (!(await this.access.canUpload(actor, task, board))) throw httpError(403, 'You cannot upload files to this task.', 'KANBAN_UPLOAD_DENIED');
    const files = await this.uploads.parseRequest(req);
    const attachments = [];
    for (const file of files) {
      const stored = await this.uploads.store({ file, boardId: idOf(board), taskId: idOf(task), uploaderId: userId(actor) });
      attachments.push(await KanbanTaskAttachment.create({
        task_id: value(task, '_id'), board_id: value(board, '_id'), disk: this.uploads.diskName,
        path: stored.objectPath, original_name: file.filename, stored_name: stored.storedName,
        size: file.buffer.length, mime_type: file.contentType, sha256: stored.sha256, kind: stored.kind,
        uploaded_by: userId(actor), active: true, metadata: { storage: stored.result?.metadata || null },
      }));
    }
    task.set('attachment_count', number(value(task, 'attachment_count', 0)) + attachments.length).bumpVersion(); await task.save();
    await this.activity.log({ req, actor, action: 'attachment.uploaded', board, task, after: { count: attachments.length }, message: `${attachments.length} attachment(s) uploaded.` });
    await this.realtime.emit('attachment.uploaded', { board_id: idOf(board), task_id: idOf(task), count: attachments.length }, { boardId: idOf(board) });
    return attachments;
  }

  async attachmentForDownload(actor, attachmentId) {
    const attachment = await findById(KanbanTaskAttachment, attachmentId);
    if (!attachment || !value(attachment, 'active', true)) throw httpError(404, 'Attachment not found.', 'KANBAN_ATTACHMENT_NOT_FOUND');
    const task = await findById(KanbanTask, value(attachment, 'task_id', ''));
    const board = task ? await findById(KanbanBoard, value(task, 'board_id', '')) : null;
    await this.access.assertViewTask(actor, task, board);
    return { attachment, task, board, disk: this.uploads.disk() };
  }

  async deleteAttachment(actor, attachmentId, req = null) {
    const { attachment, task, board, disk } = await this.attachmentForDownload(actor, attachmentId);
    if (!(await this.access.canUpload(actor, task, board))) throw httpError(403, 'You cannot delete this attachment.', 'KANBAN_ATTACHMENT_DELETE_DENIED');
    await disk.delete?.(value(attachment, 'path', '')).catch?.(() => {});
    attachment.archive(userId(actor)); await attachment.save();
    task.set('attachment_count', Math.max(0, number(value(task, 'attachment_count', 0)) - 1)).bumpVersion(); await task.save();
    await this.activity.log({ req, actor, action: 'attachment.deleted', board, task, before: attachment, message: `Attachment deleted: ${value(attachment, 'original_name', '')}` });
    await this.realtime.emit('attachment.deleted', { board_id: idOf(board), task_id: idOf(task), attachment_id: idOf(attachment) }, { boardId: idOf(board) });
    return attachment;
  }

  async reorder(actor, payload = {}, req = null) {
    const board = await findById(KanbanBoard, payload.board_id);
    if (!board) throw httpError(404, 'Board not found.', 'KANBAN_BOARD_NOT_FOUND');
    await this.access.assertEditBoard(actor, board);
    this.assertVersion(board, payload.version, 'board');
    const columns = Array.isArray(payload.columns) ? payload.columns : [];
    const tasks = Array.isArray(payload.tasks) ? payload.tasks : [];
    await mapLimit(columns, 20, async (entry) => {
      const column = await findById(KanbanColumn, entry.id);
      if (!column || idOf(value(column, 'board_id', '')) !== idOf(board)) return;
      column.set('position', number(entry.position, 0)).set('updated_by', userId(actor)).bumpVersion(); await column.save();
    });
    await mapLimit(tasks, 30, async (entry) => {
      const task = await findById(KanbanTask, entry.id);
      if (!task || idOf(value(task, 'board_id', '')) !== idOf(board)) return;
      if (!(await this.access.canEditTask(actor, task, board))) return;
      const before = safePlain(task);
      const column = await findById(KanbanColumn, entry.column_id);
      if (!column || idOf(value(column, 'board_id', '')) !== idOf(board)) return;
      task.set('column_id', value(column, '_id')).set('position', number(entry.position, 0)).set('updated_by', userId(actor));
      if (value(column, 'is_done', false) && value(task, 'status', '') !== 'done') task.complete(userId(actor));
      else task.bumpVersion();
      await task.save();
      if (idOf(before.column_id) !== idOf(value(task, 'column_id', ''))) {
        await this.activity.log({ req, actor, action: 'task.moved', board, task, before, after: task, message: `Task moved: ${value(task, 'title', '')}` });
      }
    });
    board.bumpVersion().set('updated_by', userId(actor)); await board.save();
    await this.realtime.emit('board.reordered', { board_id: idOf(board), version: value(board, 'version', 1) }, { boardId: idOf(board) });
    return board;
  }

  async notificationsFor(actor, { limit = 50 } = {}) {
    const rows = await KanbanNotification.forUser(userId(actor)).take?.(Math.min(200, limit)).get?.()
      || await KanbanNotification.forUser(userId(actor)).get();
    return rows.slice(0, Math.min(200, limit)).map((notification) => ({ ...maybePlain(notification), id: idOf(notification) }));
  }

  async markNotificationRead(actor, notificationId) {
    const notification = await findById(KanbanNotification, notificationId);
    if (!notification || String(value(notification, 'user_id', '')) !== userId(actor)) throw httpError(404, 'Notification not found.', 'KANBAN_NOTIFICATION_NOT_FOUND');
    notification.markRead(); await notification.save();
    return notification;
  }

  async publicBoard(slug, filters = {}) {
    const board = await KanbanBoard.bySlug(slug);
    if (!board || value(board, 'visibility', '') !== 'public') throw httpError(404, 'Public board not found.', 'KANBAN_PUBLIC_BOARD_NOT_FOUND');
    const columns = await KanbanColumn.forBoard(board).get();
    const tasks = await KanbanTask.forBoard(board).where('visibility', 'public').get();
    const q = lower(filters.q, 500);
    const publicTasks = tasks
      .filter((task) => ['todo', 'in_progress', 'review', 'blocked', 'done'].includes(value(task, 'status', 'todo')))
      .filter((task) => !q || `${lower(value(task, 'title', ''))} ${lower(value(task, 'description', ''))}`.includes(q))
      .map((task) => ({
        id: idOf(task), title: value(task, 'title', ''), description: value(task, 'description', ''),
        column_id: idOf(value(task, 'column_id', '')), status: value(task, 'status', 'todo'), priority: value(task, 'priority', 'normal'),
        due_date: value(task, 'due_date', null), published_at: value(task, 'published_at', null),
      }));
    return {
      board: {
        id: idOf(board), title: value(board, 'title', ''), slug: value(board, 'slug', ''), description: value(board, 'description', ''),
        color: value(board, 'color', 'primary'), icon: value(board, 'icon', 'tabler-layout-kanban'),
      },
      columns: columns.map((column) => this.columnDto(column)),
      tasks: publicTasks,
    };
  }
}

export default KanbanService;
// app/Services/Kanban/KanbanAccessService.js
'use strict';

import KanbanBoard from '#models/KanbanBoard.js';
import KanbanBoardMember from '#models/KanbanBoardMember.js';
import KanbanTask from '#models/KanbanTask.js';
import KanbanTaskAssignment from '#models/KanbanTaskAssignment.js';
import {
  value, idOf, userId, userRole, isAdmin, isStaff, httpError, findById,
} from './KanbanSupport.js';

const MEMBER_EDIT_ROLES = new Set(['owner', 'manager', 'editor']);
const MEMBER_MANAGE_ROLES = new Set(['owner', 'manager']);
const TASK_EDIT_ROLES = new Set(['assignee', 'collaborator']);

export class KanbanAccessService {
  constructor({ access = null, logger = console, cacheTtlMs = 10_000 } = {}) {
    this.access = access || globalThis.RawNodeAccess || null;
    this.logger = logger || console;
    this.cacheTtlMs = cacheTtlMs;
    this.memberCache = new Map();
    this.assignmentCache = new Map();
  }

  cacheGet(map, key) {
    const entry = map.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) { map.delete(key); return undefined; }
    return entry.value;
  }

  cacheSet(map, key, result) {
    map.set(key, { value: result || null, expiresAt: Date.now() + this.cacheTtlMs });
    return result || null;
  }

  invalidateBoard(boardId, uid = null) {
    const prefix = `${String(boardId || '')}:`;
    for (const key of this.memberCache.keys()) {
      if (key.startsWith(prefix) && (!uid || key === `${boardId}:${uid}`)) this.memberCache.delete(key);
    }
  }

  invalidateTask(taskId, uid = null) {
    const prefix = `${String(taskId || '')}:`;
    for (const key of this.assignmentCache.keys()) {
      if (key.startsWith(prefix) && (!uid || key === `${taskId}:${uid}`)) this.assignmentCache.delete(key);
    }
  }

  async member(board, user, { includePending = false } = {}) {
    const boardId = idOf(board);
    const uid = userId(user);
    if (!boardId || !uid) return null;
    const cacheKey = `${boardId}:${uid}:${includePending ? 'all' : 'accepted'}`;
    const cached = this.cacheGet(this.memberCache, cacheKey);
    if (cached !== undefined) return cached;

    let query = KanbanBoardMember
      .query()
      .where('board_id', boardId)
      .where('user_id', uid)
      .where('active', true);
    if (!includePending) query = query.where('status', 'accepted');
    return this.cacheSet(this.memberCache, cacheKey, await query.first());
  }

  async assignment(task, user, { includePending = true } = {}) {
    const taskId = idOf(task);
    const uid = userId(user);
    if (!taskId || !uid) return null;
    const cacheKey = `${taskId}:${uid}:${includePending ? 'all' : 'accepted'}`;
    const cached = this.cacheGet(this.assignmentCache, cacheKey);
    if (cached !== undefined) return cached;

    let query = KanbanTaskAssignment
      .query()
      .where('task_id', taskId)
      .where('user_id', uid)
      .where('active', true);
    if (!includePending) query = query.where('status', 'accepted');
    return this.cacheSet(this.assignmentCache, cacheKey, await query.first());
  }

  async canAbility(user, ability, subject = null, context = {}) {
    if (!user || !ability || !this.access?.can) return false;
    try { return !!(await this.access.can(user, ability, subject, { guard: 'web', ...context })); }
    catch { return false; }
  }

  async canViewBoard(user, board) {
    if (!board || value(board, 'active', true) === false || value(board, 'archived_at', null)) return false;
    const visibility = String(value(board, 'visibility', 'private')).toLowerCase();
    if (visibility === 'public') return true;
    if (!user) return false;
    if (isAdmin(user)) return true;

    const uid = userId(user);
    if (!uid) return false;
    if (String(value(board, 'owner_id', '')) === uid) return true;
    if (visibility === 'staff' && isStaff(user)) return true;
    if (visibility === 'admin') return false;

    const member = await this.member(board, user);
    return !!member;
  }

  async canManageBoard(user, board) {
    if (!user || !board) return false;
    if (isAdmin(user)) return true;
    const uid = userId(user);
    if (String(value(board, 'owner_id', '')) === uid) return true;
    const member = await this.member(board, user);
    return !!member && MEMBER_MANAGE_ROLES.has(String(value(member, 'role', '')).toLowerCase());
  }

  async canEditBoard(user, board) {
    if (!user || !board) return false;
    if (isAdmin(user)) return true;
    const uid = userId(user);
    if (String(value(board, 'owner_id', '')) === uid) return true;
    const member = await this.member(board, user);
    return !!member && MEMBER_EDIT_ROLES.has(String(value(member, 'role', '')).toLowerCase());
  }

  async canCreateBoard(user) {
    if (!user) return false;
    if (isAdmin(user)) return true;
    if (await this.canAbility(user, 'kanban.board.create')) return true;
    return ['staff', 'manager'].includes(userRole(user));
  }

  async canCreateTask(user, board) {
    if (!user || !board || !(await this.canViewBoard(user, board))) return false;
    if (isAdmin(user)) return true;
    const uid = userId(user);
    if (String(value(board, 'owner_id', '')) === uid) return true;
    const member = await this.member(board, user);
    if (member && ['owner', 'manager', 'editor', 'member'].includes(String(value(member, 'role', '')).toLowerCase())) return true;
    return String(value(board, 'visibility', '')).toLowerCase() === 'staff' && isStaff(user);
  }

  async canViewTask(user, task, board = null) {
    if (!task || value(task, 'active', true) === false || value(task, 'archived_at', null)) return false;
    const visibility = String(value(task, 'visibility', 'board')).toLowerCase();
    if (visibility === 'public') {
      const parent = board || await this.boardForTask(task);
      return !!parent && String(value(parent, 'visibility', '')).toLowerCase() === 'public';
    }
    if (!user) return false;
    if (isAdmin(user)) return true;

    const uid = userId(user);
    if (!uid) return false;
    if (String(value(task, 'owner_id', value(task, 'created_by', ''))) === uid) return true;
    if (String(value(task, 'created_by', '')) === uid) return true;

    const assignment = await this.assignment(task, user, { includePending: true });
    if (assignment && ['pending', 'accepted'].includes(String(value(assignment, 'status', '')).toLowerCase())) return true;

    const participants = Array.isArray(value(task, 'participant_ids', [])) ? value(task, 'participant_ids', []).map(String) : [];
    if (participants.includes(uid)) return true;

    if (visibility === 'private' || visibility === 'participants') return false;
    return this.canViewBoard(user, board || await this.boardForTask(task));
  }

  async canEditTask(user, task, board = null) {
    if (!user || !task) return false;
    if (isAdmin(user)) return true;

    const uid = userId(user);
    if (String(value(task, 'owner_id', value(task, 'created_by', ''))) === uid) return true;
    if (String(value(task, 'created_by', '')) === uid) return true;

    const assignment = await this.assignment(task, user, { includePending: false });
    if (assignment && TASK_EDIT_ROLES.has(String(value(assignment, 'role', '')).toLowerCase())) return true;

    return this.canEditBoard(user, board || await this.boardForTask(task));
  }

  async canAssignTask(user, taskOrBoard, board = null) {
    if (!user) return false;
    if (isAdmin(user)) return true;
    const resolvedBoard = board || (value(taskOrBoard, 'board_id', null) ? await this.boardForTask(taskOrBoard) : taskOrBoard);
    return this.canEditBoard(user, resolvedBoard);
  }

  async canArchiveTask(user, task, board = null) {
    if (!user || !task) return false;
    if (isAdmin(user)) return true;
    const uid = userId(user);
    if (String(value(task, 'owner_id', value(task, 'created_by', ''))) === uid) return true;
    return this.canManageBoard(user, board || await this.boardForTask(task));
  }

  async canComment(user, task, board = null) {
    return !!user && await this.canViewTask(user, task, board);
  }

  async canUpload(user, task, board = null) {
    return this.canEditTask(user, task, board);
  }

  async boardForTask(task) {
    return findById(KanbanBoard, value(task, 'board_id', ''));
  }

  async visibleBoards(user, { includePublic = true, includePending = false } = {}) {
    if (!user) return includePublic ? await KanbanBoard.active().where('visibility', 'public').get() : [];
    if (isAdmin(user)) return KanbanBoard.active().get();

    const uid = userId(user);
    const rows = [];
    const owned = await KanbanBoard.ownedBy(uid).get();
    rows.push(...owned);

    let memberships = KanbanBoardMember.forUser(uid);
    if (!includePending) memberships = memberships.where('status', 'accepted');
    const memberRows = await memberships.get();
    const memberIds = memberRows.map((member) => idOf(value(member, 'board_id', ''))).filter(Boolean);
    if (memberIds.length) rows.push(...await KanbanBoard.active().whereIn('_id', memberIds).get());

    if (isStaff(user)) rows.push(...await KanbanBoard.active().where('visibility', 'staff').get());
    if (includePublic) rows.push(...await KanbanBoard.active().where('visibility', 'public').get());

    const unique = new Map();
    for (const board of rows) unique.set(idOf(board), board);
    return [...unique.values()];
  }

  async assertViewBoard(user, board) {
    if (!(await this.canViewBoard(user, board))) throw httpError(404, 'Board not found.', 'KANBAN_BOARD_NOT_FOUND');
    return board;
  }

  async assertManageBoard(user, board) {
    if (!(await this.canManageBoard(user, board))) throw httpError(403, 'You cannot manage this board.', 'KANBAN_BOARD_MANAGE_DENIED');
    return board;
  }

  async assertEditBoard(user, board) {
    if (!(await this.canEditBoard(user, board))) throw httpError(403, 'You cannot edit this board.', 'KANBAN_BOARD_EDIT_DENIED');
    return board;
  }

  async assertCreateTask(user, board) {
    if (!(await this.canCreateTask(user, board))) throw httpError(403, 'You cannot create tasks on this board.', 'KANBAN_TASK_CREATE_DENIED');
    return board;
  }

  async assertViewTask(user, task, board = null) {
    if (!(await this.canViewTask(user, task, board))) throw httpError(404, 'Task not found.', 'KANBAN_TASK_NOT_FOUND');
    return task;
  }

  async assertEditTask(user, task, board = null) {
    if (!(await this.canEditTask(user, task, board))) throw httpError(403, 'You cannot edit this task.', 'KANBAN_TASK_EDIT_DENIED');
    return task;
  }

  async assertArchiveTask(user, task, board = null) {
    if (!(await this.canArchiveTask(user, task, board))) throw httpError(403, 'You cannot archive this task.', 'KANBAN_TASK_ARCHIVE_DENIED');
    return task;
  }
}

export default KanbanAccessService;

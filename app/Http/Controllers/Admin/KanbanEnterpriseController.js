// app/Http/Controllers/Admin/KanbanEnterpriseController.js
'use strict';

import { ObjectId } from '#rawmongo';
import { User } from '#models/User.js';
import { KanbanBoard } from '#models/KanbanBoard.js';
import { KanbanBoardMember } from '#models/KanbanBoardMember.js';
import { KanbanTask } from '#models/KanbanTask.js';
import { KanbanTaskAssignment } from '#models/KanbanTaskAssignment.js';
import { KanbanTaskComment } from '#models/KanbanTaskComment.js';
import { KanbanTaskAttachment } from '#models/KanbanTaskAttachment.js';
import { KanbanTaskActivityLog } from '#models/KanbanTaskActivityLog.js';
import { KanbanTaskChecklistItem } from '#models/KanbanTaskChecklistItem.js';
import { KanbanTaskLabel } from '#models/KanbanTaskLabel.js';
import { KanbanNotification } from '#models/KanbanNotification.js';
import { KanbanAccessService } from '#services/KanbanAccessService.js';
import { KanbanActivityService } from '#services/KanbanActivityService.js';
import { KanbanRealtimeService } from '#services/KanbanRealtimeService.js';
import { KanbanUploadService } from '#services/KanbanUploadService.js';

const DEFAULT_BOARDS = Object.freeze([
  { title: 'To Do', key: 'todo', color: 'secondary', order: 10, visibility: 'staff' },
  { title: 'In Progress', key: 'in-progress', color: 'primary', order: 20, visibility: 'staff' },
  { title: 'Review', key: 'review', color: 'warning', order: 30, visibility: 'staff' },
  { title: 'Done', key: 'done', color: 'success', order: 40, visibility: 'staff' },
]);

const BOARD_COLORS = new Set(['primary', 'secondary', 'success', 'danger', 'warning', 'info', 'dark']);
const PRIORITIES = new Set(['low', 'normal', 'high', 'urgent']);
const STATUSES = new Set(['todo', 'in_progress', 'review', 'blocked', 'done', 'archived']);

function clean(v) { return String(v ?? '').trim(); }
function lower(v) { return clean(v).toLowerCase(); }
function num(v, fallback = 0) { const n = Number(v); return Number.isFinite(n) ? n : fallback; }
function param(req, key) { return req?.params?.[key] ?? req?.param?.(key) ?? undefined; }
function query(req, key, fallback = undefined) { if (req?.query?.[key] !== undefined) return req.query[key]; if (typeof req?.input === 'function') { const v = req.input(key, undefined); if (v !== undefined) return v; } try { const u = new URL(req?.url || '/', 'http://rawnode.local'); if (u.searchParams.has(key)) return u.searchParams.get(key); } catch {} return fallback; }
function bodyVal(body, ...keys) { for (const key of keys) if (body && body[key] !== undefined) return body[key]; return undefined; }
function arr(v) { if (Array.isArray(v)) return [...new Set(v.map((x) => clean(x)).filter(Boolean))]; if (v == null || v === '') return []; if (typeof v === 'string') { try { const parsed = JSON.parse(v); if (Array.isArray(parsed)) return arr(parsed); } catch {} return [...new Set(v.split(',').map((x) => clean(x)).filter(Boolean))]; } return [clean(v)].filter(Boolean); }
function dateOrNull(v) { if (!v) return null; const d = new Date(v); return Number.isNaN(d.getTime()) ? null : d; }
function oid(v) { const s = clean(v?.get?.('_id') ?? v?._id ?? v?.id ?? v); return ObjectId?.isValid?.(s) ? new ObjectId(s) : s; }
function idOf(v) { return clean(v?.get?.('_id') ?? v?._id ?? v?.id ?? v); }
function publicUserId(req) { return clean(req?.user?.id || req?.user?._id || req?.authUser?.id || req?.authUser?._id || req?.session?.get?.('user_id') || req?.session?.user_id || ''); }
function roleOf(req) { return lower(req?.user?.role || req?.authUser?.role || ''); }
function responseStatus(err, fallback = 500) { const s = Number(err?.status || err?.statusCode || err?.code); return Number.isInteger(s) && s >= 400 && s <= 599 ? s : fallback; }
function safeRegex(text) { return clean(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

async function findBoard(id) { const value = idOf(id); if (!value) return null; try { const found = await KanbanBoard.find(value); if (found) return found; } catch {} try { return await KanbanBoard.query().where('_id', oid(value)).first(); } catch { return null; } }
async function findTask(id) { const value = idOf(id); if (!value) return null; try { const found = await KanbanTask.find(value); if (found) return found; } catch {} try { return await KanbanTask.query().where('_id', oid(value)).first(); } catch { return null; } }
async function findAttachment(id) { const value = idOf(id); if (!value) return null; try { const found = await KanbanTaskAttachment.find(value); if (found) return found; } catch {} try { return await KanbanTaskAttachment.query().where('_id', oid(value)).first(); } catch { return null; } }

function plain(model) { return model?.toJSON?.() || {}; }
function boardRow(board, tasks = []) { const p = plain(board); const id = idOf(board); return { ...p, id, _id: id, title: clean(p.title), color: clean(p.color || 'primary'), class: `kanban-board-${clean(p.color || 'primary')}`, item: tasks, tasks, task_count: tasks.length }; }
function taskRow(task, extras = {}) { const p = plain(task); const id = idOf(task); return { ...p, id, _id: id, board_id: clean(p.board_id), title: clean(p.title), priority: clean(p.priority || 'normal'), status: clean(p.status || 'todo'), due_date: p.due_date || null, assigned_to: arr(p.assigned_to), comments: num(p.comment_count ?? p.comments, 0), attachments: num(p.attachment_count ?? p.attachments, 0), checklist_total: num(p.checklist_total, 0), checklist_done: num(p.checklist_done, 0), ...extras }; }
function attachmentRow(a) { const p = plain(a); const id = idOf(a); return { ...p, id, _id: id, task_id: clean(p.task_id), board_id: clean(p.board_id), name: p.original_name, size: num(p.size, 0), mime_type: p.mime_type, url: `/admin/kanban/attachments/${id}/download` }; }
function commentRow(c) { const p = plain(c); const id = idOf(c); return { ...p, id, _id: id, body: clean(p.body), created_by: clean(p.created_by) }; }
function checklistRow(c) { const p = plain(c); const id = idOf(c); return { ...p, id, _id: id, title: clean(p.title), done: !!p.done }; }
function activityRow(a) { const p = plain(a); const id = idOf(a); return { ...p, id, _id: id, action: clean(p.action), actor_name: clean(p.actor_name), message: clean(p.message) }; }

export default class KanbanEnterpriseController {
  static properties = ['access', 'storage', 'events', 'app'];

  constructor(access = null, storage = null, events = null, app = null) {
    this.app = app;
    this.accessService = new KanbanAccessService({ access });
    this.activity = new KanbanActivityService();
    this.realtime = new KanbanRealtimeService({ app });
    this.storage = storage;
    this.events = events;
  }

  index(req, res) { return res.render('app-kanban'); }

  async currentUser(req) { return req.user || req.authUser || null; }

  async ensureDefaultBoards(req) {
    let boards = await KanbanBoard.active().get();
    if (boards.length) return boards;
    const uid = publicUserId(req) || 'system';
    for (const board of DEFAULT_BOARDS) {
      const created = await KanbanBoard.create({ ...board, owner_id: uid, created_by: uid, updated_by: uid, active: true });
      await KanbanBoardMember.create({ board_id: created.get('_id'), user_id: uid, role: 'owner', invited_by: uid, accepted_at: new Date(), active: true });
      await this.activity.log({ req, action: 'board.created', board: created, message: `Board created: ${created.get('title')}` });
    }
    return KanbanBoard.active().get();
  }

  async data(req, res) {
    try {
      const user = await this.currentUser(req);
      const visibleIds = await this.accessService.visibleBoardIdsFor(user);
      let boards = await this.ensureDefaultBoards(req);
      if (Array.isArray(visibleIds)) boards = boards.filter((b) => visibleIds.includes(idOf(b)));

      const boardIds = boards.map((b) => idOf(b));
      let taskQuery = KanbanTask.active();
      if (boardIds.length) taskQuery = taskQuery.whereIn('board_id', boardIds.map(oid));
      else taskQuery = null;

      let tasks = taskQuery ? await taskQuery.get() : [];
      tasks = this.filterTasks(tasks, req);

      const byBoard = new Map();
      for (const task of tasks.map((t) => taskRow(t))) {
        if (!byBoard.has(task.board_id)) byBoard.set(task.board_id, []);
        byBoard.get(task.board_id).push(task);
      }

      const rows = boards.map((b) => boardRow(b, (byBoard.get(idOf(b)) || []).sort((a, b) => num(a.position) - num(b.position))));
      return res.json({ ok: true, boards: rows, data: rows, summary: this.summary(rows), filters: this.filterState(req) });
    } catch (err) { return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not load Kanban data.' }); }
  }

  filterTasks(tasks, req) {
    const assigned = clean(query(req, 'assigned_to', ''));
    const status = clean(query(req, 'status', ''));
    const priority = clean(query(req, 'priority', ''));
    const board = clean(query(req, 'board_id', ''));
    const search = clean(query(req, 'q', ''));
    const due = clean(query(req, 'due', ''));

    return tasks.filter((task) => {
      const row = taskRow(task);
      if (assigned && !row.assigned_to.includes(assigned)) return false;
      if (status && row.status !== status) return false;
      if (priority && row.priority !== priority) return false;
      if (board && row.board_id !== board) return false;
      if (search) { const re = new RegExp(safeRegex(search), 'i'); if (!re.test(row.title) && !re.test(row.description || '')) return false; }
      if (due === 'overdue') { const d = dateOrNull(row.due_date); if (!d || d >= new Date()) return false; }
      if (due === 'today') { const d = dateOrNull(row.due_date); const now = new Date(); if (!d || d.toDateString() !== now.toDateString()) return false; }
      return true;
    });
  }

  filterState(req) { return { q: query(req, 'q', ''), assigned_to: query(req, 'assigned_to', ''), status: query(req, 'status', ''), priority: query(req, 'priority', ''), due: query(req, 'due', ''), board_id: query(req, 'board_id', '') }; }
  summary(boards) { const tasks = boards.flatMap((b) => b.tasks || []); return { boards: boards.length, tasks: tasks.length, overdue: tasks.filter((t) => dateOrNull(t.due_date) && dateOrNull(t.due_date) < new Date() && t.status !== 'done').length, completed: tasks.filter((t) => t.status === 'done').length }; }

  async storeBoard(req, res) {
    try {
      const user = await this.currentUser(req);
      await this.accessService.assert(user, 'kanban.board.create');
      const body = req.body || {};
      const title = clean(bodyVal(body, 'title', 'name', 'boardTitle'));
      if (!title) return res.status(422).json({ ok: false, message: 'Board title is required.' });
      const payload = { title, key: KanbanBoard.slugify(bodyVal(body, 'key') || title), description: clean(body.description), color: BOARD_COLORS.has(clean(body.color)) ? clean(body.color) : 'primary', order: num(body.order, Date.now()), visibility: clean(body.visibility || 'private'), owner_id: publicUserId(req), created_by: publicUserId(req), updated_by: publicUserId(req), active: true };
      const board = await KanbanBoard.create(payload);
      await KanbanBoardMember.create({ board_id: board.get('_id'), user_id: publicUserId(req), role: 'owner', invited_by: publicUserId(req), accepted_at: new Date(), active: true });
      await this.activity.log({ req, action: 'board.created', board, after: plain(board), message: `Board created: ${title}` });
      await this.notify('board.created', { board_id: idOf(board), board: boardRow(board, []) });
      return res.status(201).json({ ok: true, message: 'Board created.', board: boardRow(board, []) });
    } catch (err) { return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not create board.' }); }
  }

  async updateBoard(req, res) {
    try {
      const board = await findBoard(param(req, 'id'));
      if (!board) return res.status(404).json({ ok: false, message: 'Board not found.' });
      const user = await this.currentUser(req);
      if (!(await this.accessService.canEditBoard(user, board))) return res.status(403).json({ ok: false, message: 'Forbidden.' });
      const before = plain(board);
      const body = req.body || {};
      for (const key of ['title', 'description', 'visibility']) if (body[key] !== undefined) board.set(key, clean(body[key]));
      if (body.color !== undefined) board.set('color', BOARD_COLORS.has(clean(body.color)) ? clean(body.color) : 'primary');
      if (body.order !== undefined) board.set('order', num(body.order));
      board.set('updated_by', publicUserId(req));
      await board.save();
      await this.activity.log({ req, action: 'board.updated', board, before, after: plain(board), message: `Board updated: ${board.get('title')}` });
      await this.notify('board.updated', { board_id: idOf(board), board: boardRow(board, []) });
      return res.json({ ok: true, message: 'Board updated.', board: boardRow(board, []) });
    } catch (err) { return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not update board.' }); }
  }

  async inviteMember(req, res) {
    try {
      const board = await findBoard(param(req, 'id'));
      if (!board) return res.status(404).json({ ok: false, message: 'Board not found.' });
      const user = await this.currentUser(req);
      if (!(await this.accessService.canEditBoard(user, board))) return res.status(403).json({ ok: false, message: 'Forbidden.' });
      const userId = clean(req.body?.user_id || req.body?.userId);
      if (!userId) return res.status(422).json({ ok: false, message: 'User id is required.' });
      const role = ['manager', 'viewer', 'member'].includes(clean(req.body?.role)) ? clean(req.body.role) : 'member';
      let member = await KanbanBoardMember.forBoard(board).where('user_id', userId).first();
      if (member) member.set('role', role).set('active', true).set('invited_by', publicUserId(req));
      else member = new KanbanBoardMember({ board_id: board.get('_id'), user_id: userId, role, invited_by: publicUserId(req), invited_at: new Date(), active: true });
      await member.save();
      await this.activity.log({ req, action: 'board.member.invited', board, message: `User invited to board: ${userId}` });
      await this.createNotification(userId, board, null, 'board.invited', 'Board invitation', `You were invited to ${board.get('title')}.`);
      await this.notify('board.member.invited', { board_id: idOf(board), user_id: userId, role });
      return res.json({ ok: true, message: 'Board member saved.' });
    } catch (err) { return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not invite board member.' }); }
  }

  async storeTask(req, res) {
    try {
      const body = req.body || {};
      const board = await findBoard(bodyVal(body, 'board_id', 'boardId', 'board'));
      if (!board) return res.status(404).json({ ok: false, message: 'Board not found.' });
      const user = await this.currentUser(req);
      await this.accessService.assert(user, 'kanban.task.create', board, { board });
      const payload = await this.taskPayload(body, req, board);
      payload.created_by = publicUserId(req);
      payload.active = true;
      const task = await KanbanTask.create(payload);
      await this.syncAssignments(task, arr(payload.assigned_to), req, board);
      await this.activity.log({ req, action: 'task.created', board, task, after: plain(task), message: `Task created: ${task.get('title')}` });
      await this.notify('task.created', { board_id: idOf(board), task: taskRow(task) });
      return res.status(201).json({ ok: true, message: 'Task created.', task: taskRow(task) });
    } catch (err) { return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not create task.' }); }
  }

  async taskPayload(body, req, board) {
    const title = clean(bodyVal(body, 'title', 'taskTitle'));
    if (!title) throw Object.assign(new Error('Task title is required.'), { statusCode: 422 });
    const assigned = await this.validateAssignees(board, arr(bodyVal(body, 'assigned_to', 'assignedTo')), req);
    const status = STATUSES.has(clean(body.status)) ? clean(body.status) : 'todo';
    const priority = PRIORITIES.has(clean(body.priority)) ? clean(body.priority) : 'normal';
    return { title, description: clean(body.description), board_id: board.get('_id'), position: num(body.position, Date.now()), status, priority, due_date: dateOrNull(bodyVal(body, 'due_date', 'dueDate')), start_date: dateOrNull(body.start_date), label: clean(body.label || 'General'), label_color: clean(body.label_color || 'primary'), assigned_to: assigned, watcher_ids: arr(body.watcher_ids), updated_by: publicUserId(req) };
  }

  async findAssignableUser(userId) {
    const id = clean(userId);
    if (!id) return null;

    try {
      const found = await User.find(id);
      if (found) return found;
    } catch {}

    try {
      return await User.query().where('_id', oid(id)).first();
    } catch {
      return null;
    }
  }

  async ensureBoardMember(board, userId, req, role = 'member') {
    const id = clean(userId);
    if (!id) return null;

    let member = await KanbanBoardMember
      .forBoard(board)
      .where('user_id', id)
      .first();

    if (member) {
      member
        .set('active', true)
        .set('role', clean(member.get('role') || role) || role)
        .set('invited_by', publicUserId(req))
        .set('accepted_at', member.get('accepted_at') || new Date());
    } else {
      member = new KanbanBoardMember({
        board_id: board.get('_id'),
        user_id: id,
        role,
        invited_by: publicUserId(req),
        invited_at: new Date(),
        accepted_at: new Date(),
        active: true,
      });
    }

    await member.save();
    return member;
  }

  async validateAssignees(board, ids, req = null) {
    const unique = [...new Set(arr(ids))];
    if (!unique.length) return [];

    const actor = await this.currentUser(req);
    const actorId = publicUserId(req);
    const visibility = lower(board.get('visibility') || 'private');
    const staffVisible = ['staff', 'team'].includes(visibility);
    const canEditBoard = actor
      ? await this.accessService.canEditBoard(actor, board).catch(() => false)
      : false;

    const allowed = new Set([
      clean(board.get('owner_id')),
      actorId,
    ].filter(Boolean));

    const members = await KanbanBoardMember.forBoard(board).get();
    for (const member of members) {
      if (member.get('active') !== false) allowed.add(clean(member.get('user_id')));
    }

    const missing = unique.filter((id) => !allowed.has(id));

    // Staff-visible boards should feel natural in day-to-day bar operations:
    // when a manager/admin/authorized staff member assigns a valid staff user,
    // automatically add that user to the board instead of failing the task save.
    if (missing.length && (canEditBoard || staffVisible)) {
      const rejected = [];

      for (const userId of missing) {
        const user = await this.findAssignableUser(userId);
        const role = lower(user?.get?.('role') || user?.role || '');

        if (!user || !['staff', 'admin', 'super-admin'].includes(role)) {
          rejected.push(userId);
          continue;
        }

        await this.ensureBoardMember(board, userId, req, 'member');
        allowed.add(userId);
      }

      if (rejected.length) {
        throw Object.assign(
          new Error('One or more assignees are not active staff/admin users.'),
          { statusCode: 422, rejected }
        );
      }
    }

    const out = unique.filter((id) => allowed.has(id));

    if (out.length !== unique.length) {
      throw Object.assign(
        new Error('One or more assignees are not board members.'),
        { statusCode: 422 }
      );
    }

    return out;
  }

  async showTask(req, res) {
    try {
      const task = await findTask(param(req, 'id'));
      if (!task) return res.status(404).json({ ok: false, message: 'Task not found.' });
      const user = await this.currentUser(req);
      if (!(await this.accessService.canViewTask(user, task))) return res.status(403).json({ ok: false, message: 'Forbidden.' });
      return res.json({ ok: true, task: await this.taskDetail(task) });
    } catch (err) { return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not load task.' }); }
  }

  async taskDetail(task) {
    const [comments, attachments, checklist, activity, assignments] = await Promise.all([
      KanbanTaskComment.forTask(task).get(),
      KanbanTaskAttachment.forTask(task).get(),
      KanbanTaskChecklistItem.forTask(task).get(),
      this.latestActivityForTask(task),
      KanbanTaskAssignment.forTask(task).get(),
    ]);
    return { ...taskRow(task), comments_list: comments.map(commentRow), attachments_list: attachments.map(attachmentRow), checklist: checklist.map(checklistRow), activity: activity.map(activityRow), assignments: assignments.map(plain) };
  }

  async latestActivityForTask(task) {
    const builder = KanbanTaskActivityLog.forTask(task);
    try {
      if (typeof builder.latest === 'function' && typeof builder.take === 'function') {
        return await builder.latest('createdAt').take(100).get();
      }
    } catch {}

    const rows = await KanbanTaskActivityLog.forTask(task).get();
    return rows
      .sort((a, b) => new Date(b.get?.('createdAt') || b.createdAt || 0) - new Date(a.get?.('createdAt') || a.createdAt || 0))
      .slice(0, 100);
  }

  async updateTask(req, res) {
    try {
      const task = await findTask(param(req, 'id'));
      if (!task) return res.status(404).json({ ok: false, message: 'Task not found.' });
      const user = await this.currentUser(req);
      await this.accessService.assert(user, 'kanban.task.update', task, { task });
      const before = plain(task);
      let board = await findBoard(task.get('board_id'));
      if (req.body?.board_id && clean(req.body.board_id) !== idOf(board)) {
        const nextBoard = await findBoard(req.body.board_id);
        if (!nextBoard) return res.status(404).json({ ok: false, message: 'Target board not found.' });
        if (!(await this.accessService.canViewBoard(user, nextBoard))) return res.status(403).json({ ok: false, message: 'Forbidden.' });
        board = nextBoard;
      }
      const patch = await this.taskPayload({ ...plain(task), ...(req.body || {}), board_id: idOf(board) }, req, board);
      for (const [key, value] of Object.entries(patch)) task.set(key, value);
      if (patch.status === 'done' && before.status !== 'done') task.complete(publicUserId(req));
      await task.save();
      await this.syncAssignments(task, arr(task.get('assigned_to')), req, board);
      await this.activity.log({ req, action: before.board_id !== String(task.get('board_id')) ? 'task.moved' : 'task.updated', board, task, before, after: plain(task), message: `Task updated: ${task.get('title')}` });
      await this.notify('task.updated', { board_id: idOf(board), task: taskRow(task) });
      return res.json({ ok: true, message: 'Task updated.', task: taskRow(task) });
    } catch (err) { return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not update task.' }); }
  }

  async destroyTask(req, res) {
    try {
      const task = await findTask(param(req, 'id'));
      if (!task) return res.status(404).json({ ok: false, message: 'Task not found.' });
      const user = await this.currentUser(req);
      await this.accessService.assert(user, 'kanban.task.delete', task, { task });
      const board = await findBoard(task.get('board_id'));
      task.archive(publicUserId(req));
      await task.save();
      await this.activity.log({ req, action: 'task.archived', board, task, before: plain(task), message: `Task archived: ${task.get('title')}` });
      await this.notify('task.archived', { board_id: idOf(board), task_id: idOf(task) });
      return res.json({ ok: true, message: 'Task archived.' });
    } catch (err) { return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not archive task.' }); }
  }

  async syncAssignments(task, userIds, req, board) {
    const existing = await KanbanTaskAssignment.forTask(task).get();
    const next = new Set(userIds);
    for (const row of existing) { if (!next.has(clean(row.get('user_id')))) { row.archive(); await row.save(); } }
    for (const uid of userIds) {
      let row = existing.find((x) => clean(x.get('user_id')) === uid);
      if (row) { row.set('active', true); await row.save(); }
      else row = await KanbanTaskAssignment.create({ task_id: task.get('_id'), board_id: board.get('_id'), user_id: uid, assigned_by: publicUserId(req), assigned_at: new Date(), active: true });
      await this.createNotification(uid, board, task, 'task.assigned', 'Task assigned', `You were assigned: ${task.get('title')}`);
    }
  }

  async addComment(req, res) {
    try {
      const task = await findTask(param(req, 'id'));
      if (!task) return res.status(404).json({ ok: false, message: 'Task not found.' });
      const user = await this.currentUser(req);
      await this.accessService.assert(user, 'kanban.comment', task, { task });
      const body = clean(req.body?.body || req.body?.comment);
      if (!body) return res.status(422).json({ ok: false, message: 'Comment is required.' });
      const board = await findBoard(task.get('board_id'));
      const mentioned = arr(req.body?.mentioned_user_ids || [...body.matchAll(/@([a-zA-Z0-9_.-]+)/g)].map((m) => m[1]));
      const comment = await KanbanTaskComment.create({ task_id: task.get('_id'), board_id: board.get('_id'), body, mentioned_user_ids: mentioned, created_by: publicUserId(req), active: true });
      task.set('comment_count', num(task.get('comment_count'), 0) + 1); await task.save();
      await this.activity.log({ req, action: 'comment.added', board, task, after: plain(comment), message: 'Comment added.' });
      for (const uid of mentioned) await this.createNotification(uid, board, task, 'mention', 'You were mentioned', body.slice(0, 160));
      await this.notify('comment.added', { board_id: idOf(board), task_id: idOf(task), comment: commentRow(comment) });
      return res.status(201).json({ ok: true, message: 'Comment added.', comment: commentRow(comment) });
    } catch (err) { return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not add comment.' }); }
  }

  async addChecklistItem(req, res) {
    try {
      const task = await findTask(param(req, 'id'));
      if (!task) return res.status(404).json({ ok: false, message: 'Task not found.' });
      const user = await this.currentUser(req);
      await this.accessService.assert(user, 'kanban.task.update', task, { task });
      const title = clean(req.body?.title);
      if (!title) return res.status(422).json({ ok: false, message: 'Checklist item title is required.' });
      const board = await findBoard(task.get('board_id'));
      const count = (await KanbanTaskChecklistItem.forTask(task).get()).length;
      const item = await KanbanTaskChecklistItem.create({ task_id: task.get('_id'), board_id: board.get('_id'), title, position: count + 1, created_by: publicUserId(req), active: true });
      task.set('checklist_total', num(task.get('checklist_total'), 0) + 1); await task.save();
      await this.activity.log({ req, action: 'checklist.added', board, task, after: plain(item), message: `Checklist added: ${title}` });
      await this.notify('checklist.added', { board_id: idOf(board), task_id: idOf(task), item: checklistRow(item) });
      return res.status(201).json({ ok: true, item: checklistRow(item) });
    } catch (err) { return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not add checklist item.' }); }
  }

  async toggleChecklistItem(req, res) {
    try {
      const task = await findTask(param(req, 'id'));
      const item = await KanbanTaskChecklistItem.query().where('_id', oid(param(req, 'itemId'))).first();
      if (!task || !item) return res.status(404).json({ ok: false, message: 'Checklist item not found.' });
      const user = await this.currentUser(req);
      await this.accessService.assert(user, 'kanban.task.update', task, { task });
      const wasDone = !!item.get('done');
      if (wasDone) item.markOpen(); else item.markDone(publicUserId(req));
      await item.save();
      const all = await KanbanTaskChecklistItem.forTask(task).get();
      task.set('checklist_total', all.length).set('checklist_done', all.filter((x) => x.get('done')).length); await task.save();
      const board = await findBoard(task.get('board_id'));
      await this.activity.log({ req, action: 'checklist.toggled', board, task, after: plain(item), message: `Checklist ${item.get('done') ? 'completed' : 'reopened'}: ${item.get('title')}` });
      await this.notify('checklist.toggled', { board_id: idOf(board), task_id: idOf(task), item: checklistRow(item) });
      return res.json({ ok: true, item: checklistRow(item), task: taskRow(task) });
    } catch (err) { return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not update checklist item.' }); }
  }

  async uploadAttachment(req, res) {
    try {
      const task = await findTask(param(req, 'id'));
      if (!task) return res.status(404).json({ ok: false, message: 'Task not found.' });
      const user = await this.currentUser(req);
      await this.accessService.assert(user, 'kanban.attachment.upload', task, { task });
      const board = await findBoard(task.get('board_id'));
      const uploader = new KanbanUploadService({ storage: this.storage });
      const files = await uploader.parseRequest(req);
      const uploaded = [];
      for (const file of files) {
        const stored = await uploader.store({ file, boardId: idOf(board), taskId: idOf(task), uploaderId: publicUserId(req) });
        const attachment = await KanbanTaskAttachment.create({ task_id: task.get('_id'), board_id: board.get('_id'), disk: uploader.diskName, path: stored.objectPath, original_name: file.filename, stored_name: stored.storedName, size: file.buffer.length, mime_type: file.contentType, kind: file.contentType.startsWith('image/') ? 'image' : 'file', uploaded_by: publicUserId(req), active: true, metadata: { storage: stored.result || null } });
        uploaded.push(attachmentRow(attachment));
        await this.activity.log({ req, action: 'attachment.uploaded', board, task, after: plain(attachment), message: `File uploaded: ${file.filename}` });
      }
      task.set('attachment_count', num(task.get('attachment_count'), 0) + uploaded.length); await task.save();
      await this.notify('attachment.uploaded', { board_id: idOf(board), task_id: idOf(task), attachments: uploaded });
      return res.status(201).json({ ok: true, message: 'Attachment uploaded.', attachments: uploaded });
    } catch (err) { return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not upload attachment.' }); }
  }

  async downloadAttachment(req, res) {
    try {
      const attachment = await findAttachment(param(req, 'id'));
      if (!attachment || !attachment.get('active')) return res.status(404).send('Attachment not found.');
      const task = await findTask(attachment.get('task_id'));
      const user = await this.currentUser(req);
      if (!(await this.accessService.canViewTask(user, task))) return res.status(403).send('Forbidden.');
      const disk = this.storage.disk(attachment.get('disk') || 'public');
      const data = await disk.read(attachment.get('path'));
      res.header?.('content-type', attachment.get('mime_type') || 'application/octet-stream');
      res.header?.('content-disposition', `inline; filename="${String(attachment.get('original_name')).replace(/"/g, '')}"`);
      return res.send(data);
    } catch (err) { return res.status(responseStatus(err)).send(err?.message || 'Could not download attachment.'); }
  }

  async deleteAttachment(req, res) {
    try {
      const attachment = await findAttachment(param(req, 'id'));
      if (!attachment || !attachment.get('active')) return res.status(404).json({ ok: false, message: 'Attachment not found.' });
      const task = await findTask(attachment.get('task_id'));
      const user = await this.currentUser(req);
      await this.accessService.assert(user, 'kanban.task.update', task, { task });
      const board = await findBoard(attachment.get('board_id'));
      attachment.archive(publicUserId(req)); await attachment.save();
      task.set('attachment_count', Math.max(0, num(task.get('attachment_count'), 0) - 1)); await task.save();
      await this.activity.log({ req, action: 'attachment.deleted', board, task, before: plain(attachment), message: `File deleted: ${attachment.get('original_name')}` });
      await this.notify('attachment.deleted', { board_id: idOf(board), task_id: idOf(task), attachment_id: idOf(attachment) });
      return res.json({ ok: true, message: 'Attachment deleted.' });
    } catch (err) { return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not delete attachment.' }); }
  }

  async reorder(req, res) {
    try {
      const user = await this.currentUser(req);
      const tasks = Array.isArray(req.body?.tasks) ? req.body.tasks : [];
      for (const entry of tasks) {
        const task = await findTask(entry.id || entry._id || entry.task_id);
        if (!task) continue;
        await this.accessService.assert(user, 'kanban.task.update', task, { task });
        const before = plain(task);
        const board = await findBoard(entry.board_id || entry.boardId || entry.board || task.get('board_id'));
        if (!board) continue;
        task.set('board_id', board.get('_id')).set('position', num(entry.position ?? entry.order, 0)).set('updated_by', publicUserId(req));
        if (entry.status && STATUSES.has(clean(entry.status))) task.set('status', clean(entry.status));
        await task.save();
        await this.activity.log({ req, action: 'task.moved', board, task, before, after: plain(task), message: `Task moved: ${task.get('title')}` });
        await this.notify('task.moved', { board_id: idOf(board), task: taskRow(task) });
      }
      return res.json({ ok: true, message: 'Kanban order saved.' });
    } catch (err) { return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not reorder Kanban.' }); }
  }

  async users(req, res) {
    try {
      const rows = await User.query().whereIn('role', ['staff', 'admin', 'super-admin']).get();
      return res.json({ ok: true, users: rows.map((u) => ({ id: idOf(u), name: clean(u.get('name') || `${u.get('first_name') || ''} ${u.get('last_name') || ''}`), email: u.get('email'), role: u.get('role') })) });
    } catch (err) { return res.status(responseStatus(err)).json({ ok: false, message: err?.message || 'Could not load users.' }); }
  }

  async createNotification(userId, board, task, type, title, body) {
    if (!userId) return null;
    try { return await KanbanNotification.create({ user_id: String(userId), board_id: board?.get?.('_id') || null, task_id: task?.get?.('_id') || null, type, title, body }); } catch { return null; }
  }

  async notify(event, payload) {
    await this.realtime.emit(event, payload);
    try { await this.events?.dispatch?.(`kanban:${event}`, payload); } catch {}
  }
}

export { KanbanEnterpriseController };
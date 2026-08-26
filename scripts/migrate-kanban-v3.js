// scripts/migrate-kanban-v3.js
// Converts legacy kanban_boards (which represented columns) into true workspaces + columns.
'use strict';

import { Application } from '../src/foundation/Application.js';
import { Model } from '#rawmongo';
import { User } from '../app/Models/User.js';
import KanbanBoard from '../app/Models/KanbanBoard.js';
import KanbanColumn from '../app/Models/KanbanColumn.js';
import KanbanBoardMember from '../app/Models/KanbanBoardMember.js';
import KanbanTask from '../app/Models/KanbanTask.js';
import KanbanTaskAssignment from '../app/Models/KanbanTaskAssignment.js';
import KanbanTaskComment from '../app/Models/KanbanTaskComment.js';
import KanbanTaskAttachment from '../app/Models/KanbanTaskAttachment.js';
import KanbanTaskActivityLog from '../app/Models/KanbanTaskActivityLog.js';
import KanbanTaskChecklistItem from '../app/Models/KanbanTaskChecklistItem.js';
import KanbanTaskLabel from '../app/Models/KanbanTaskLabel.js';
import KanbanNotification from '../app/Models/KanbanNotification.js';
import KanbanService from '../app/Services/Kanban/KanbanService.js';
import { idOf, value, userId } from '../app/Services/Kanban/KanbanSupport.js';

class LegacyKanbanBoard extends Model {
  static strict = false;
  static get collectionName() { return 'kanban_boards'; }
}
class LegacyKanbanBoardMember extends Model {
  static strict = false;
  static get collectionName() { return 'kanban_board_members'; }
}
Model.register(LegacyKanbanBoard);
Model.register(LegacyKanbanBoardMember);

function slug(valueToSlug) {
  return String(valueToSlug || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'column';
}

async function upsertWorkspaceMember(board, memberLike, fallbackInviter) {
  const uid = String(value(memberLike, 'user_id', '') || '');
  if (!uid) return null;
  let member = await KanbanBoardMember.query().where('board_id', idOf(board)).where('user_id', uid).first();
  const role = ['owner', 'manager', 'editor', 'member', 'viewer'].includes(String(value(memberLike, 'role', '')).toLowerCase())
    ? String(value(memberLike, 'role')).toLowerCase()
    : 'member';
  if (!member) member = new KanbanBoardMember({ board_id: value(board, '_id'), user_id: uid });
  member
    .set('role', uid === String(value(board, 'owner_id', '')) ? 'owner' : role)
    .set('status', 'accepted')
    .set('invited_by', String(value(memberLike, 'invited_by', fallbackInviter) || fallbackInviter || 'system'))
    .set('invited_at', value(memberLike, 'invited_at', new Date()) || new Date())
    .set('responded_at', new Date())
    .set('accepted_at', value(memberLike, 'accepted_at', new Date()) || new Date())
    .set('active', true);
  await member.save();
  return member;
}

async function rewriteBoardReference(ModelClass, oldBoardId, workspaceId) {
  const rows = await ModelClass.query().where('board_id', oldBoardId).get();
  for (const row of rows) {
    row.set('board_id', workspaceId);
    await row.save();
  }
  return rows.length;
}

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

const stats = {
  legacyBoards: 0,
  workspacesCreated: 0,
  columnsCreated: 0,
  tasksMigrated: 0,
  membershipsMigrated: 0,
  referencesRewritten: 0,
  defaultBoardsEnsured: 0,
  skipped: 0,
};

try {
  const users = await User.query().get();
  const userMap = new Map(users.map((user) => [userId(user), user]));
  const fallbackOwner = users.find((user) => ['super-admin', 'admin'].includes(String(value(user, 'role', '')).toLowerCase())) || users[0] || null;
  const fallbackOwnerId = fallbackOwner ? userId(fallbackOwner) : '';

  const legacyBoards = await LegacyKanbanBoard.query().get();
  stats.legacyBoards = legacyBoards.length;
  const groups = new Map();

  for (const legacy of legacyBoards) {
    const ownerId = String(value(legacy, 'owner_id', value(legacy, 'created_by', fallbackOwnerId)) || fallbackOwnerId);
    if (!ownerId) { stats.skipped++; continue; }
    if (!groups.has(ownerId)) groups.set(ownerId, []);
    groups.get(ownerId).push(legacy);
  }

  const mapping = new Map();
  for (const [ownerId, columns] of groups) {
    const owner = userMap.get(ownerId) || fallbackOwner;
    if (!owner) { stats.skipped += columns.length; continue; }

    let workspace = await KanbanBoard.systemFor(ownerId, 'legacy-operations');
    if (!workspace) {
      const staffVisible = columns.some((column) => ['staff', 'team'].includes(String(value(column, 'visibility', '')).toLowerCase()));
      workspace = await KanbanBoard.create({
        title: 'Operations (Migrated)',
        slug: `operations-${ownerId.replace(/[^a-z0-9]/gi, '').slice(-8) || Date.now()}-migrated`,
        description: 'Automatically migrated from the original RawNode Kanban columns.',
        owner_id: ownerId,
        system_key: 'legacy-operations',
        kind: 'team',
        visibility: staffVisible ? 'staff' : 'private',
        default_task_visibility: staffVisible ? 'board' : 'private',
        color: 'primary',
        icon: 'tabler-history',
        active: true,
        created_by: ownerId,
        updated_by: ownerId,
        metadata: { migrated_from: 'kanban_boards', migrated_at: new Date().toISOString() },
      });
      stats.workspacesCreated++;
    }

    await service.ensureOwnerMembership(workspace, owner);

    for (const [index, legacy] of columns.entries()) {
      const oldId = idOf(legacy);
      const key = `${slug(value(legacy, 'key', value(legacy, 'title', 'column')))}-${oldId.slice(-6)}`;
      let column = await KanbanColumn.query().where('board_id', idOf(workspace)).where('key', key).first();
      if (!column) {
        column = await KanbanColumn.create({
          board_id: value(workspace, '_id'),
          title: String(value(legacy, 'title', 'Untitled Column')),
          key,
          color: String(value(legacy, 'color', 'secondary')),
          position: Number(value(legacy, 'order', value(legacy, 'position', (index + 1) * 10))) || (index + 1) * 10,
          is_done: /done|complete/i.test(String(value(legacy, 'key', value(legacy, 'title', '')))),
          active: value(legacy, 'active', true) !== false,
          created_by: String(value(legacy, 'created_by', ownerId)),
          updated_by: String(value(legacy, 'updated_by', ownerId)),
          metadata: { legacy_board_id: oldId },
        });
        stats.columnsCreated++;
      }
      mapping.set(oldId, { workspace, column, legacyId: value(legacy, '_id') });

      const legacyMembers = await LegacyKanbanBoardMember.query().where('board_id', value(legacy, '_id')).get();
      for (const legacyMember of legacyMembers) {
        await upsertWorkspaceMember(workspace, legacyMember, ownerId);
        stats.membershipsMigrated++;
      }
    }
  }

  for (const [oldBoardId, pair] of mapping) {
    const legacyObjectId = pair.legacyId || oldBoardId;
    const tasks = await KanbanTask.query().where('board_id', legacyObjectId).get();
    for (const task of tasks) {
      const ownerId = String(value(task, 'owner_id', value(task, 'created_by', value(pair.workspace, 'owner_id', fallbackOwnerId))) || fallbackOwnerId);
      const assigned = Array.isArray(value(task, 'assigned_to', [])) ? value(task, 'assigned_to', []).map(String) : [];
      task
        .set('legacy_board_id', legacyObjectId)
        .set('board_id', value(pair.workspace, '_id'))
        .set('column_id', value(pair.column, '_id'))
        .set('owner_id', ownerId)
        .set('visibility', value(pair.workspace, 'visibility', 'private') === 'private' ? 'private' : 'board')
        .set('assignee_ids', assigned)
        .set('participant_ids', assigned)
        .set('version', Number(value(task, 'version', 1)) || 1);
      await task.save();
      stats.tasksMigrated++;
    }

    for (const ModelClass of [
      KanbanTaskAssignment,
      KanbanTaskComment,
      KanbanTaskAttachment,
      KanbanTaskActivityLog,
      KanbanTaskChecklistItem,
      KanbanTaskLabel,
      KanbanNotification,
    ]) {
      stats.referencesRewritten += await rewriteBoardReference(ModelClass, legacyObjectId, value(pair.workspace, '_id'));
    }
  }

  for (const user of users.filter((row) => ['staff', 'manager', 'admin', 'super-admin'].includes(String(value(row, 'role', '')).toLowerCase()) && String(value(row, 'status', 'active')) === 'active')) {
    await service.ensureDefaultBoards(user);
    stats.defaultBoardsEnsured++;
  }

  console.log(JSON.stringify({ ok: true, ...stats }, null, 2));
} finally {
  await app.shutdown?.();
}

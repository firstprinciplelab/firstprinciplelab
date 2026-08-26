// app/Services/Kanban/KanbanActivityService.js
'use strict';

import KanbanTaskActivityLog from '#models/KanbanTaskActivityLog.js';
import { idOf, userId, userDisplay, value, safePlain } from './KanbanSupport.js';

function requestId(req) {
  return String(req?.id || req?.requestId || req?.headers?.['x-request-id'] || req?.header?.('x-request-id') || '');
}
function requestIp(req) {
  return String(req?.ip || req?.socket?.remoteAddress || req?.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
}
function userAgent(req) { return String(req?.headers?.['user-agent'] || req?.header?.('user-agent') || ''); }

export function diffObjects(before = {}, after = {}) {
  const changes = {};
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  for (const key of keys) {
    const a = before?.[key];
    const b = after?.[key];
    if (JSON.stringify(a) !== JSON.stringify(b)) changes[key] = { before: a, after: b };
  }
  return changes;
}

export class KanbanActivityService {
  constructor({ logger = console } = {}) { this.logger = logger || console; }

  async log({ req = null, actor = null, action, board = null, task = null, before = {}, after = {}, changes = null, message = '', metadata = {} } = {}) {
    if (!action) return null;
    const resolvedActor = actor || req?.user || req?.authUser || null;
    try {
      return await KanbanTaskActivityLog.create({
        board_id: board ? value(board, '_id', null) : null,
        task_id: task ? value(task, '_id', null) : null,
        action,
        actor_id: userId(resolvedActor) || String(metadata.actor_id || 'system'),
        actor_name: userDisplay(resolvedActor) || String(metadata.actor_name || 'System'),
        before: safePlain(before),
        after: safePlain(after),
        changes: changes || diffObjects(safePlain(before), safePlain(after)),
        message,
        request_id: requestId(req),
        ip: requestIp(req),
        user_agent: userAgent(req),
        metadata: { ...metadata, board_id: board ? idOf(board) : '', task_id: task ? idOf(task) : '' },
      });
    } catch (error) {
      this.logger?.warn?.('[KanbanActivityService] Activity log failed.', { message: error?.message || String(error), action });
      return null;
    }
  }
}

export default KanbanActivityService;

// app/Services/Calendar/CalendarActivityService.js

import CalendarActivityLog from '#models/CalendarActivityLog.js';
import { idOf, userId, value } from './CalendarAccessService.js';

function requestMeta(req) {
  const headers = req?.headers || {};
  return {
    request_id: String(req?.id || req?.requestId || headers['x-request-id'] || ''),
    ip: String(req?.ip || req?.socket?.remoteAddress || req?.raw?.socket?.remoteAddress || ''),
    user_agent: String(headers['user-agent'] || req?.header?.('user-agent') || '').slice(0, 500),
  };
}

function plain(model) {
  if (!model) return {};
  if (typeof model.toJSON === 'function') return model.toJSON();
  if (typeof model.toObject === 'function') return model.toObject();
  return { ...model };
}

function diff(before = {}, after = {}) {
  const changes = {};
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  const ignored = new Set(['updatedAt', 'createdAt']);

  for (const key of keys) {
    if (ignored.has(key)) continue;
    const left = before?.[key];
    const right = after?.[key];
    if (JSON.stringify(left) !== JSON.stringify(right)) changes[key] = { from: left, to: right };
  }
  return changes;
}

export class CalendarActivityService {
  constructor({ logger = console } = {}) {
    this.logger = logger || console;
  }

  async log({ calendar, event = null, actor = null, action, summary = '', before = null, after = null, req = null, metadata = {} }) {
    try {
      const beforeDoc = before ? plain(before) : {};
      const afterDoc = after ? plain(after) : {};

      return await CalendarActivityLog.create({
        calendar_id: idOf(calendar) || String(value(event, 'calendar_id', '') || ''),
        event_id: event ? idOf(event) : '',
        actor_id: userId(actor) || String(value(event, 'updated_by', value(event, 'created_by', '')) || ''),
        action: String(action || 'calendar.activity'),
        summary: String(summary || '').slice(0, 500),
        before: beforeDoc,
        after: afterDoc,
        changes: diff(beforeDoc, afterDoc),
        ...requestMeta(req),
        metadata: metadata && typeof metadata === 'object' ? metadata : {},
      });
    } catch (error) {
      this.logger?.warn?.('[CalendarActivityService] log failed', { error: error?.message || String(error), action });
      return null;
    }
  }
}

export default CalendarActivityService;
